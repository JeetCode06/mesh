jest.mock('../events/event-audience', () => ({
  ...jest.requireActual('../events/event-audience'),
  // Who may come is covered by the API suite; here everyone may.
  assertCanAttend: jest.fn().mockResolvedValue(undefined),
  canAttend: jest.fn().mockResolvedValue(true),
  audienceCollegeIds: jest.fn().mockResolvedValue(null),
}));
import { IntegrationsService } from '../integrations/integrations.service';
jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { InboxService } from '../inbox/inbox.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Club } from '../clubs/entities/club.entity';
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
import {
  Event,
  EventStatus,
  EventVisibility,
} from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { QuestionType } from '../common/forms/form';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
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
    status: EventStatus.PUBLISHED,
    visibility: EventVisibility.PUBLIC,
    registration_form: [],
    requires_approval: false,
    registered_count: 0,
    is_online: false,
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

/** Values the ConfigService mock returns; tests set RAZORPAY_KEY_ID as needed. */
let configValues: Record<string, string | undefined> = {};

/** The organising club as payment setup sees it. */
const upiClub = {
  id: 'club-1',
  name: 'Robotics',
  settings: { modules: { funds: true }, upi_id: 'robotics@okbank' },
};
const plainClub = { id: 'club-1', name: 'Robotics', settings: {} };

function makeQueryRunner(
  event: Event | null,
  confirmedCount: number,
  existingReg: Registration | null,
  existingWaitlist: Waitlist | null,
  lastWaitlist: Waitlist | null,
  club: object = plainClub,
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

  const membershipRepo = {
    findOne: jest.fn().mockResolvedValue(null),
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
        if (entity === ClubMembership) return membershipRepo;
        if (entity === Club)
          return { findOne: jest.fn().mockResolvedValue(club) };
      }),
      // Seat taken: UPDATE ... RETURNING gives [rows, affectedCount].
      query: jest.fn().mockResolvedValue([[{ id: 'event-1' }], 1]),
    },
    _registrationRepo: registrationRepo,
    _membershipRepo: membershipRepo,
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
    } as any;
    emailService = {
      sendRegistrationConfirmed: jest.fn().mockResolvedValue(undefined),
    } as any;
    dataSource = {
      createQueryRunner: jest.fn(),
      getRepository: jest.fn(() => {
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
        { provide: InboxService, useValue: { notify: jest.fn() } },
        { provide: IntegrationsService, useValue: { emit: jest.fn() } },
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
          useValue: {
            getOrThrow: jest.fn().mockReturnValue(QR_SECRET),
            get: jest.fn((key: string) => configValues[key]),
          },
        },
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

    describe('paid events', () => {
      afterEach(() => (configValues = {}));

      it('with a club UPI ID, holds the seat and waits for the payment', async () => {
        const qr = makeQueryRunner(
          makeEvent({ price: 100 }),
          0,
          null,
          null,
          null,
          upiClub,
        );
        dataSource.createQueryRunner.mockReturnValue(qr);

        const result = (await service.create(
          { eventId: 'event-1' },
          'user-1',
        )) as Registration;

        expect(result.status).toBe(RegistrationStatus.PENDING_PAYMENT);
        expect(result.payment_method).toBe('UPI');
        expect(result.payment_ref).toMatch(/^MSH-[A-Z2-9]{6}$/);
        expect(Number(result.price_at_registration)).toBe(100);
        expect(qr.manager.query).toHaveBeenCalled(); // seat held
        expect(result.qr_code_hash).toBeFalsy();
      });

      it('without one, falls back to Razorpay when this server has keys', async () => {
        configValues = { RAZORPAY_KEY_ID: 'rzp_test' };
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
        expect(result.payment_method).toBe('RAZORPAY');
        expect(qr.manager.query).not.toHaveBeenCalled();
      });

      it('refuses when the club has no way to take payments', async () => {
        const qr = makeQueryRunner(
          makeEvent({ price: 100 }),
          0,
          null,
          null,
          null,
        );
        dataSource.createQueryRunner.mockReturnValue(qr);
        await expect(
          service.create({ eventId: 'event-1' }, 'user-1'),
        ).rejects.toThrow('hasn’t set up a way to collect payments');
      });

      it('a UPI ID only counts when the funds module is on', async () => {
        const qr = makeQueryRunner(
          makeEvent({ price: 100 }),
          0,
          null,
          null,
          null,
          {
            ...upiClub,
            settings: { ...upiClub.settings, modules: { funds: false } },
          },
        );
        dataSource.createQueryRunner.mockReturnValue(qr);
        await expect(
          service.create({ eventId: 'event-1' }, 'user-1'),
        ).rejects.toThrow(BadRequestException);
      });
    });

    it('lets someone who cancelled register again, on the same row', async () => {
      const cancelled = makeRegistration({
        id: 'old-reg',
        status: RegistrationStatus.CANCELLED,
        payment_ref: 'MSH-OLD234',
      });
      const qr = makeQueryRunner(makeEvent(), 0, cancelled, null, null);
      dataSource.createQueryRunner.mockReturnValue(qr);

      const result = (await service.create(
        { eventId: 'event-1' },
        'user-1',
      )) as Registration;

      expect(result.id).toBe('old-reg');
      expect(result.status).toBe(RegistrationStatus.CONFIRMED);
      expect(result.payment_ref).toBeNull();
      expect(qr.manager.query).toHaveBeenCalledWith(
        expect.stringContaining('SET registered_at'),
        ['old-reg', expect.any(Date)],
      );
    });

    it('still refuses a second live registration', async () => {
      const qr = makeQueryRunner(
        makeEvent(),
        0,
        makeRegistration({ status: RegistrationStatus.CONFIRMED }),
        null,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);
      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('refuses events that are not published', async () => {
      const qr = makeQueryRunner(
        makeEvent({ status: EventStatus.DRAFT }),
        0,
        null,
        null,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);
      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow('Registrations are not open.');
    });

    it('keeps members-only events to club members', async () => {
      const qr = makeQueryRunner(
        makeEvent({ visibility: EventVisibility.MEMBERS }),
        0,
        null,
        null,
        null,
      );
      dataSource.createQueryRunner.mockReturnValue(qr);
      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('treats capacity 0 as unlimited', async () => {
      const qr = makeQueryRunner(
        makeEvent({ capacity: 0, registered_count: 500 }),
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
      expect(result.status).toBe(RegistrationStatus.CONFIRMED);
    });

    it('reports a full event when the last seat went meanwhile', async () => {
      const qr = makeQueryRunner(makeEvent(), 0, null, null, null);
      qr.manager.query.mockResolvedValue([[], 0]);
      dataSource.createQueryRunner.mockReturnValue(qr);
      await expect(
        service.create({ eventId: 'event-1' }, 'user-1'),
      ).rejects.toThrow('This event is full.');
    });

    describe('with a registration form', () => {
      const form = [
        {
          id: 'year',
          label: 'Year',
          type: QuestionType.SINGLE_CHOICE,
          required: true,
          options: ['1', '2'],
        },
      ];

      it('stores valid answers with a snapshot of the questions', async () => {
        const qr = makeQueryRunner(
          makeEvent({ registration_form: form }),
          0,
          null,
          null,
          null,
        );
        dataSource.createQueryRunner.mockReturnValue(qr);
        const result = (await service.create(
          { eventId: 'event-1', answers: { year: '2' } },
          'user-1',
        )) as Registration;
        expect(result.answers).toEqual({ year: '2' });
        expect(result.form_snapshot).toEqual(form);
      });

      it('rejects missing required answers', async () => {
        const qr = makeQueryRunner(
          makeEvent({ registration_form: form }),
          0,
          null,
          null,
          null,
        );
        dataSource.createQueryRunner.mockReturnValue(qr);
        await expect(
          service.create({ eventId: 'event-1', answers: {} }, 'user-1'),
        ).rejects.toThrow(BadRequestException);
      });
    });

    it('holds registrations for approval without taking a seat', async () => {
      const qr = makeQueryRunner(
        makeEvent({ requires_approval: true }),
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
      expect(result.status).toBe(RegistrationStatus.AWAITING_APPROVAL);
      expect(qr.manager.query).not.toHaveBeenCalled();
      expect(redisService.set).not.toHaveBeenCalled();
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

  describe('review()', () => {
    const awaiting = () =>
      makeRegistration({ status: RegistrationStatus.AWAITING_APPROVAL });

    function withManager(opts: {
      event?: Partial<Event>;
      registration?: Registration | null;
      organiser?: boolean;
      club?: object;
    }) {
      const registrationRepo = {
        findOne: jest.fn().mockResolvedValue(opts.registration ?? awaiting()),
        save: jest.fn((r: Registration) => Promise.resolve(r)),
      };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Event) {
            return {
              findOne: jest.fn().mockResolvedValue(makeEvent(opts.event)),
            };
          }
          if (entity === ClubMembership) {
            return {
              findOne: jest
                .fn()
                .mockResolvedValue(
                  opts.organiser === false ? null : { role: 'lead' },
                ),
            };
          }
          if (entity === Club) {
            return {
              findOne: jest.fn().mockResolvedValue(opts.club ?? plainClub),
            };
          }
          return registrationRepo;
        }),
        query: jest.fn().mockResolvedValue([[{ id: 'event-1' }], 1]),
      };
      dataSource.transaction = jest.fn((cb: (m: unknown) => unknown) =>
        cb(manager),
      );
      return manager;
    }

    it('approving a free registration takes a seat and confirms it', async () => {
      const manager = withManager({});
      const result = await service.review('event-1', 'reg-1', true, 'lead-1');
      expect(result.status).toBe(RegistrationStatus.CONFIRMED);
      expect(result.qr_code_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(manager.query).toHaveBeenCalled();
    });

    it('approving a paid registration starts the club’s UPI payment', async () => {
      const manager = withManager({ event: { price: 50 }, club: upiClub });
      const result = await service.review('event-1', 'reg-1', true, 'lead-1');
      expect(result.status).toBe(RegistrationStatus.PENDING_PAYMENT);
      expect(result.payment_method).toBe('UPI');
      expect(result.price_at_registration).toBe(50);
      expect(manager.query).toHaveBeenCalled(); // seat held
    });

    it('approving a paid registration falls back to Razorpay', async () => {
      configValues = { RAZORPAY_KEY_ID: 'rzp_test' };
      withManager({ event: { price: 50 } });
      const result = await service.review('event-1', 'reg-1', true, 'lead-1');
      configValues = {};
      expect(result.status).toBe(RegistrationStatus.PENDING);
    });

    it('rejecting frees nothing and marks it rejected', async () => {
      const manager = withManager({});
      const result = await service.review('event-1', 'reg-1', false, 'lead-1');
      expect(result.status).toBe(RegistrationStatus.REJECTED);
      expect(manager.query).not.toHaveBeenCalled();
    });

    it('refuses anyone outside the club’s leads and core team', async () => {
      withManager({ organiser: false });
      await expect(
        service.review('event-1', 'reg-1', true, 'member-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses to decide twice', async () => {
      withManager({ registration: makeRegistration() });
      await expect(
        service.review('event-1', 'reg-1', true, 'lead-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('confirmByOrderId()', () => {
    it('sets status to CONFIRMED and generates HMAC QR hash', async () => {
      const event = makeEvent();
      const reg = makeRegistration({
        razorpay_order_id: 'order-abc',
        status: RegistrationStatus.PENDING,
        user_id: 'user-1',
        event_id: 'event-1',
        event: event,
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
        event: event,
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
        event: makeEvent(),
        user: { id: 'user-1' } as any,
        qr_code_hash: 'some-hash',
      });

      const promotedEvent = makeEvent({ price: 0 });

      // Build a mock queryRunner that handles Registration, Waitlist, AND Event repos
      const registrationRepo = {
        // The ticket being cancelled, then no earlier row for the promoted person.
        findOne: jest.fn().mockResolvedValueOnce(reg).mockResolvedValue(null),
        save: jest
          .fn()
          .mockImplementation((r: any) =>
            Promise.resolve({ id: 'promoted-reg-1', ...r }),
          ),
        create: jest
          .fn()
          .mockImplementation((dto: any) => ({ id: 'promoted-reg-1', ...dto })),
      };
      const shiftUp = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({}),
      };
      const waitlistRepo = {
        findOne: jest.fn().mockResolvedValue(nextInLine),
        remove: jest.fn().mockResolvedValue({}),
        createQueryBuilder: jest.fn(() => shiftUp),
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
      expect(shiftUp.execute).toHaveBeenCalled();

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
        event: makeEvent(),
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
        event: makeEvent(),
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
        event: makeEvent(),
        user: { id: 'user-1' } as any,
      });
      const regRepo = (service as any).registrationRepo;
      regRepo.findOne = jest.fn().mockResolvedValue(reg);

      const result = await service.getQrCode('reg-1', 'user-1');
      expect(result.qr_code_hash).toBe('abc123');
    });
  });
});
