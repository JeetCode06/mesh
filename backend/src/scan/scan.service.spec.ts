jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';

import { ScanService } from './scan.service';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { RedisService } from '../redis/redis.service';
import { GuestsService } from '../guests/guests.service';
import { AuditService } from '../audit/audit.service';

// ── Helpers ───────────────────────────────────────────────────────────────────

const hoursFromNow = (h: number): Date =>
  new Date(Date.now() + h * 3600 * 1000);

function makeEvent(
  overrides: Partial<{
    start_time: Date;
    end_time: Date;
    club_id: string;
  }> = {},
) {
  return {
    id: 'event-1',
    title: 'Test Event',
    club_id: 'club-1',
    start_time: hoursFromNow(-3),
    end_time: hoursFromNow(3),
    ...overrides,
  };
}

function makeRegistration(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 'reg-1',
    user_id: 'student-1',
    event_id: 'event-1',
    qr_code_hash: 'valid-hash',
    status: RegistrationStatus.CONFIRMED,
    checked_in_at: null,
    event: makeEvent() as any,
    user: { id: 'student-1', name: 'Bob', email: 'bob@example.com' } as any,
    ...overrides,
  } as Registration;
}

function makeMembership(role = 'lead'): ClubMembership {
  return {
    id: 'm-1',
    user_id: 'scanner-1',
    club_id: 'club-1',
    role,
  } as ClubMembership;
}

// ── Test suite ────────────────────────────────────────────────────────────────

describe('ScanService', () => {
  let service: ScanService;
  let regRepo: jest.Mocked<any>;
  let membershipRepo: jest.Mocked<any>;
  let redisService: jest.Mocked<RedisService>;

  beforeEach(async () => {
    // save must be present — scan() calls regRepo.save() after marking ATTENDED.
    regRepo = {
      findOne: jest.fn(),
      save: jest.fn().mockImplementation((r: any) => Promise.resolve(r)),
    };
    membershipRepo = { findOne: jest.fn() };
    redisService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn(),
      del: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScanService,
        { provide: getRepositoryToken(Registration), useValue: regRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: membershipRepo,
        },
        { provide: RedisService, useValue: redisService },
        // GuestsService injected for guest QR fallback path.
        {
          provide: GuestsService,
          useValue: {
            findByQrHash: jest.fn().mockResolvedValue(null),
            markAttended: jest.fn(),
          },
        },
        // AuditService for scan logging
        {
          provide: AuditService,
          useValue: {
            log: jest.fn(),
            logAction: jest.fn(),
          },
        },
      ],
    }).compile();
    organiserTesting.membershipRepo = membershipRepo;

    service = module.get<ScanService>(ScanService);
  });

  // ── Cache paths ───────────────────────────────────────────────────────────

  it('uses cache-hit path: loads registration by PK when Redis returns an ID', async () => {
    const reg = makeRegistration();
    redisService.get = jest.fn().mockResolvedValue('reg-1');
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    const result = await service.scan('valid-hash', 'scanner-1');

    expect(regRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'reg-1' } }),
    );
    expect(result.message).toContain('Check-in successful');
  });

  it('falls back to Postgres hash lookup on cache miss', async () => {
    const reg = makeRegistration();
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await service.scan('valid-hash', 'scanner-1');

    expect(regRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ where: { qr_code_hash: 'valid-hash' } }),
    );
  });

  // ── Not found ─────────────────────────────────────────────────────────────

  it('throws NotFoundException for unknown QR hash', async () => {
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(null);
    // GuestsService.findByQrHash returns null (see beforeEach mock)

    await expect(service.scan('garbage-hash', 'scanner-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  // ── Check-in window ────────────────────────────────────────────────────────

  it('throws BadRequestException when event has not started yet', async () => {
    const reg = makeRegistration({
      event: makeEvent({
        start_time: hoursFromNow(3),
        end_time: hoursFromNow(5),
      }) as any,
    });
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws BadRequestException when event has already ended', async () => {
    const reg = makeRegistration({
      event: makeEvent({
        start_time: hoursFromNow(-5),
        end_time: hoursFromNow(-1),
      }) as any,
    });
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  // ── Permission check ───────────────────────────────────────────────────────

  it('throws ForbiddenException when scanner is not a club member', async () => {
    const reg = makeRegistration();
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(null);

    await expect(service.scan('valid-hash', 'stranger-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('throws ForbiddenException when club member role is not in SCANNER_ROLES', async () => {
    const reg = makeRegistration();
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest
      .fn()
      .mockResolvedValue(makeMembership('member'));

    await expect(service.scan('valid-hash', 'member-user')).rejects.toThrow(
      ForbiddenException,
    );
  });

  // ── Ticket status checks ───────────────────────────────────────────────────

  it('throws BadRequestException for a CANCELLED ticket', async () => {
    const reg = makeRegistration({ status: RegistrationStatus.CANCELLED });
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws BadRequestException when ticket has already been scanned (ATTENDED)', async () => {
    const reg = makeRegistration({ status: RegistrationStatus.ATTENDED });
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws BadRequestException for a PENDING (unpaid) ticket', async () => {
    const reg = makeRegistration({ status: RegistrationStatus.PENDING });
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

    await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each([RegistrationStatus.AWAITING_APPROVAL, RegistrationStatus.REJECTED])(
    'refuses a %s ticket',
    async (status) => {
      const reg = makeRegistration({ status });
      redisService.get = jest.fn().mockResolvedValue(null);
      regRepo.findOne = jest.fn().mockResolvedValue(reg);
      membershipRepo.findOne = jest.fn().mockResolvedValue(makeMembership());

      await expect(service.scan('valid-hash', 'scanner-1')).rejects.toThrow(
        'This ticket is not confirmed.',
      );
    },
  );

  it('checks someone in by hand with the same rules', async () => {
    const reg = makeRegistration();
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    regRepo.save = jest.fn().mockImplementation((r: any) => Promise.resolve(r));
    membershipRepo.findOne = jest
      .fn()
      .mockResolvedValue(makeMembership('volunteer'));

    const result = await service.checkInManually('reg-1', 'volunteer-1');

    expect(reg.status).toBe(RegistrationStatus.ATTENDED);
    expect(result.attendee.scanned_by_role).toBe('volunteer');
  });

  // ── Successful scan ────────────────────────────────────────────────────────

  it('marks ticket as ATTENDED and returns attendee summary', async () => {
    const reg = makeRegistration();
    redisService.get = jest.fn().mockResolvedValue(null);
    regRepo.findOne = jest.fn().mockResolvedValue(reg);
    regRepo.save = jest.fn().mockImplementation((r: any) => Promise.resolve(r));
    membershipRepo.findOne = jest
      .fn()
      .mockResolvedValue(makeMembership('lead'));

    const result = await service.scan('valid-hash', 'scanner-1');

    expect(reg.status).toBe(RegistrationStatus.ATTENDED);
    expect(reg.checked_in_at).toBeInstanceOf(Date);
    expect(result.attendee.name).toBe('Bob');
    expect(result.attendee.scanned_by_role).toBe('lead');
  });
});
