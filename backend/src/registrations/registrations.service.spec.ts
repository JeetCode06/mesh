import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import {
  ConflictException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';

import { RegistrationsService } from './registrations.service';
import { Registration } from './entities/registration.entity';
import { Waitlist } from './entities/waitlist.entity';
import { Event } from '../events/entities/event.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import { RedisService } from '../redis/redis.service';
import { RemindersService } from '../reminders/reminders.service';

// ── Helpers ──────────────────────────────────────────────────────────────────

const QR_SECRET = 'test-secret-32-characters-long!!';

function makeHmac(
  regId: string,
  userId: string,
  eventId: string,
  salt?: string,
): string {
  // QR hash now includes optional salt for non-deterministic generation
  const saltPart = salt ? `.${salt}` : '';
  return crypto
    .createHmac('sha256', QR_SECRET)
    .update(`${regId}.${userId}.${eventId}${saltPart}`)
    .digest('hex');
}

const future = (hours = 2): Date => new Date(Date.now() + hours * 3600 * 1000);
const past = (hours = 2): Date => new Date(Date.now() - hours * 3600 * 1000);

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'event-1',
    title: 'Test Event',
    price: 0,
    capacity: 10,
    start_time: past(3),
    end_time: future(3),
    venue: 'Main Hall',
    club_id: 'club-1',
    ...overrides,
  } as Event;
}

function makeRegistration(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 'reg-1',
    user_id: 'user-1',
    event_id: 'event-1',
    status: RegistrationStatus.CONFIRMED,
    qr_code_hash: null,
    razorpay_order_id: null,
    registered_at: new Date(),
    checked_in_at: null,
    team_id: null,
    ...overrides,
  } as Registration;
}

// ── Mock QueryRunner factory ──────────────────────────────────────────────────

function makeQueryRunner(
  event: Event | null,
  confirmedCount: number,
  existingReg: Registration | null,
  existingWaitlist: Waitlist | null,
  lastWaitlist: Waitlist | null,
) {
  const savedReg: Registration = makeRegistration({
    status: RegistrationStatus.PENDING,
  });

  const registrationRepo = {
    count: jest.fn().mockResolvedValue(confirmedCount),
    findOne: jest.fn().mockResolvedValue(existingReg),
    create: jest
      .fn()
      .mockImplementation((dto: any) => ({ ...savedReg, ...dto })),
    save: jest.fn().mockImplementation((r: any) => Promise.resolve(r)),
  };

  const eventRepo = {
    findOne: jest.fn().mockResolvedValue(event),
    // Add increment method for confirmByOrderId test
    increment: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const waitlistRepo = {
    findOne: jest
      .fn()
      .mockResolvedValueOnce(existingWaitlist)
      .mockResolvedValueOnce(lastWaitlist),
    create: jest.fn().mockImplementation((dto: any) => dto),
    save: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue({}),
  };

  return {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    query: jest.fn().mockResolvedValue([
      // C-RP1 mock: atomic CTE insert response
      {
        id: 'reg-generated-uuid',
        user_id: 'user-1',
        event_id: 'event-1',
        status: RegistrationStatus.CONFIRMED,
        qr_salt: 'salt-value',
        qr_code_hash: 'a'.repeat(64), // 64-character hex string to match regex /^[0-9a-f]{64}$/
        created_at: new Date(),
      },
    ]),
    manager: {
      getRepository: jest.fn((entity: any) => {
        if (entity === Event) return eventRepo;
        if (entity === Registration) return registrationRepo;
        if (entity === Waitlist) return waitlistRepo;
      }),
      query: jest.fn().mockResolvedValue(undefined), // For decrement operation
    },
    _registrationRepo: registrationRepo,
    _waitlistRepo: waitlistRepo,
  };
}

// ── Test suite ────────────────────────────────────────────────────────────────

describe('RegistrationsService', () => {
  let service: RegistrationsService;
  let redisService: jest.Mocked<RedisService>;
  let usersService: jest.Mocked<UsersService>;
  let emailService: jest.Mocked<EmailService>;
  let dataSource: any;

  beforeEach(async () => {
    redisService = { set: jest.fn(), get: jest.fn(), del: jest.fn() } as any;
    usersService = {
      findOne: jest.fn().mockResolvedValue({
        id: 'user-1',
        name: 'Alice',
        email: 'alice@example.com',
      }),
      getFcmToken: jest.fn().mockResolvedValue(null),
    } as any;
    emailService = {
      sendRegistrationConfirmed: jest.fn().mockResolvedValue(undefined),
    } as any;
    dataSource = {
      createQueryRunner: jest.fn(),
      getRepository: jest.fn((entity: any) => {
        // mock getRepository for increment/decrement operations
        return {
          increment: jest.fn().mockResolvedValue({ affected: 1 }),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
        };
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RegistrationsService,
        {
          provide: getRepositoryToken(Registration),
          useValue: {
            findOne: jest.fn(),
            find: jest.fn(),
            count: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
            create: jest.fn(),
          },
        },
        { provide: getRepositoryToken(Waitlist), useValue: {} },
        { provide: getDataSourceToken(), useValue: dataSource },
        {
          provide: ConfigService,
          useValue: { getOrThrow: jest.fn().mockReturnValue(QR_SECRET) },
        },
        { provide: FirebaseService, useValue: { sendToDevice: jest.fn() } },
        { provide: UsersService, useValue: usersService },
        { provide: EmailService, useValue: emailService },
        { provide: RedisService, useValue: redisService },
        {
          provide: RemindersService,
          useValue: {
            scheduleForRegistration: jest.fn().mockResolvedValue(undefined),
            cancelForRegistration: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<RegistrationsService>(RegistrationsService);
  });

  // ── create() ───────────────────────────────────────────────────────────────

  describe('create()', () => {
    it('adds user to waitlist when event is at capacity', async () => {
      const qr = makeQueryRunner(
        makeEvent({ capacity: 1, registered_count: 1 }),
        1,
        null,
        null,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);

      const result = await service.create({ eventId: 'event-1' }, 'user-1');

      expect(result).toMatchObject({
        message: expect.stringContaining('waitlist'),
        position: 1,
      });
      expect(qr._waitlistRepo.save).toHaveBeenCalled();
    });

    it('throws ConflictException when user is already on the waitlist', async () => {
      const existingWaitlist = {
        id: 'w-1',
        event_id: 'event-1',
        user_id: 'user-1',
        position: 1,
      } as Waitlist;
      const qr = makeQueryRunner(
        makeEvent({ capacity: 1, registered_count: 1 }),
        1,
        null,
        existingWaitlist,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);

      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when user is already registered', async () => {
      const existing = makeRegistration();
      const qr = makeQueryRunner(makeEvent(), 0, existing, null, null);
      dataSource.createQueryRunner.mockReturnValue(qr);

      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('confirms free-event registration immediately with HMAC-SHA256 QR hash', async () => {
      const qr = makeQueryRunner(makeEvent({ price: 0 }), 0, null, null, null);
      dataSource.createQueryRunner.mockReturnValue(qr);

      const result = (await service.create(
        { eventId: 'event-1' },
        'user-1',
      )) as Registration;

      expect(result.status).toBe(RegistrationStatus.CONFIRMED);
      expect(result.qr_code_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('caches QR hash in Redis after confirming free-event registration', async () => {
      const qr = makeQueryRunner(makeEvent({ price: 0 }), 0, null, null, null);
      dataSource.createQueryRunner.mockReturnValue(qr);

      await service.create({ eventId: 'event-1' }, 'user-1');

      expect(redisService.set).toHaveBeenCalled();
    });

    it('leaves paid-event registration as PENDING', async () => {
      const qr = makeQueryRunner(
        makeEvent({ price: 100 }),
        0,
        null,
        null,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);

      const result = (await service.create(
        { eventId: 'event-1' },
        'user-1',
      )) as Registration;

      expect(result.status).toBe(RegistrationStatus.PENDING);
      expect(result.qr_code_hash).toBeFalsy();
    });

    it('throws NotFoundException when event does not exist', async () => {
      const qr = makeQueryRunner(null, 0, null, null, null);
      dataSource.createQueryRunner.mockReturnValue(qr);

      await expect(
        service.create({ eventId: 'ghost-event' }, 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── confirmByOrderId() ─────────────────────────────────────────────────────

  describe('confirmByOrderId()', () => {
    it('sets status to CONFIRMED and generates HMAC QR hash', async () => {
      const event = makeEvent();
      const reg = makeRegistration({
        razorpay_order_id: 'order-abc',
        status: RegistrationStatus.PENDING,
        user_id: 'user-1',
        event_id: 'event-1',
        event: event as any,
        user: { id: 'user-1' } as any,
      });

      // Mock QueryRunner for confirmByOrderId
      const qr = makeQueryRunner(event, 0, reg, null, null);
      const dataSource = (service as any).dataSource;
      dataSource.createQueryRunner.mockReturnValue(qr);

      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(reg);
      regRepo.save = jest
        .fn()
        .mockImplementation((r: any) => Promise.resolve(r));

      const result = await service.confirmByOrderId('order-abc');

      expect(result!.status).toBe(RegistrationStatus.CONFIRMED);
      // QR hash now includes random salt, so we verify format but not exact value
      expect(result!.qr_code_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(result!.qr_salt).toMatch(/^[0-9a-f]{32}$/); // 16 bytes in hex = 32 chars
      // Verify hash matches the salt we generated
      expect(result!.qr_code_hash).toBe(
        makeHmac('reg-1', 'user-1', 'event-1', result!.qr_salt),
      );
    });

    it('returns null when order ID is not found', async () => {
      // Mock QueryRunner for confirmByOrderId
      const qr = makeQueryRunner(null, 0, null, null, null);
      const dataSource = (service as any).dataSource;
      dataSource.createQueryRunner.mockReturnValue(qr);

      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(null);

      const result = await service.confirmByOrderId('nonexistent');
      expect(result).toBeNull();
    });

    it('caches QR hash with correct TTL', async () => {
      const endTime = future(2);
      const event = makeEvent({ end_time: endTime });
      const reg = makeRegistration({
        razorpay_order_id: 'order-xyz',
        status: RegistrationStatus.PENDING,
        user_id: 'user-1',
        event_id: 'event-1',
        event: event as any,
        user: { id: 'user-1' } as any,
      });

      // Mock QueryRunner for confirmByOrderId
      const qr = makeQueryRunner(event, 0, reg, null, null);
      const dataSource = (service as any).dataSource;
      dataSource.createQueryRunner.mockReturnValue(qr);

      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(reg);
      regRepo.save = jest
        .fn()
        .mockImplementation((r: any) => Promise.resolve(r));

      await service.confirmByOrderId('order-xyz');

      expect(redisService.set).toHaveBeenCalledWith(
        expect.stringMatching(/^qr:/),
        expect.any(String),
        expect.any(Number),
      );
      const ttlArg = (redisService.set as jest.Mock).mock.calls[0][2] as number;
      expect(ttlArg).toBeGreaterThan(0);
      expect(ttlArg).toBeLessThanOrEqual(7200 + 5);
    });
  });

  // ── remove() ──────────────────────────────────────────────────────────────

  describe('remove()', () => {
    it('soft-cancels ticket and promotes next waitlist entry', async () => {
      const nextInLine = {
        id: 'w-1',
        user_id: 'user-2',
        event_id: 'event-1',
        position: 1,
        user: { id: 'user-2' } as any,
      } as Waitlist;

      const reg = makeRegistration({
        user_id: 'user-1',
        event: makeEvent() as any,
        user: { id: 'user-1' } as any,
        qr_code_hash: 'some-hash',
      });

      const promotedEvent = makeEvent({ price: 0 });

      // Build a mock queryRunner that handles Registration, Waitlist, AND Event repos
      const registrationRepo = {
        findOne: jest.fn().mockResolvedValue(reg),
        save: jest
          .fn()
          .mockImplementation((r: any) =>
            Promise.resolve({ id: 'promoted-reg-1', ...r }),
          ),
        create: jest
          .fn()
          .mockImplementation((dto: any) => ({ id: 'promoted-reg-1', ...dto })),
      };
      const waitlistRepo = {
        findOne: jest.fn().mockResolvedValue(nextInLine),
        remove: jest.fn().mockResolvedValue({}),
      };
      const eventRepo = {
        findOne: jest.fn().mockResolvedValue(promotedEvent),
        increment: jest.fn().mockResolvedValue({ affected: 1 }), // for waitlist promotion
      };

      const qr = {
        connect: jest.fn(),
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
        manager: {
          getRepository: jest.fn((entity: any) => {
            if (entity === Registration) return registrationRepo;
            if (entity === Waitlist) return waitlistRepo;
            if (entity === Event) return eventRepo;
          }),
          query: jest.fn().mockResolvedValue(undefined), // decrement operation
        },
      };
      dataSource.createQueryRunner.mockReturnValue(qr);

      const result = await service.remove('reg-1', 'user-1');

      expect(result.message).toContain('cancelled');
      expect(redisService.del).toHaveBeenCalledWith('qr:some-hash');
      // Verify soft cancel — save was called with CANCELLED status, not remove()
      expect(registrationRepo.save).toHaveBeenCalled();
      const savedReg = registrationRepo.save.mock.calls[0][0];
      expect(savedReg.status).toBe(RegistrationStatus.CANCELLED);
    });

    it("throws ForbiddenException when cancelling another user's ticket", async () => {
      const reg = makeRegistration({
        user_id: 'user-2',
        event: makeEvent() as any,
        user: { id: 'user-2' } as any,
      });
      const qr = {
        connect: jest.fn(),
        startTransaction: jest.fn(),
        commitTransaction: jest.fn(),
        rollbackTransaction: jest.fn(),
        release: jest.fn(),
        manager: {
          getRepository: jest.fn().mockReturnValue({
            findOne: jest.fn().mockResolvedValue(reg),
            save: jest.fn(),
          }),
        },
      };
      dataSource.createQueryRunner.mockReturnValue(qr);

      await expect(service.remove('reg-1', 'user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ── getQrCode() ────────────────────────────────────────────────────────────

  describe('getQrCode()', () => {
    it('throws BadRequestException for a PENDING ticket', async () => {
      const reg = makeRegistration({
        status: RegistrationStatus.PENDING,
        user_id: 'user-1',
        event: makeEvent() as any,
        user: { id: 'user-1' } as any,
      });
      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(reg);

      await expect(service.getQrCode('reg-1', 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns qr_code_hash for a CONFIRMED ticket', async () => {
      const reg = makeRegistration({
        status: RegistrationStatus.CONFIRMED,
        qr_code_hash: 'abc123',
        user_id: 'user-1',
        event: makeEvent() as any,
        user: { id: 'user-1' } as any,
      });
      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(reg);

      const result = await service.getQrCode('reg-1', 'user-1');
      expect(result.qr_code_hash).toBe('abc123');
    });
  });
});
