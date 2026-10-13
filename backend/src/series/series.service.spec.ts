import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bull';
import { ConfigService } from '@nestjs/config';
import { SeriesService } from './series.service';
import { EventSeries } from './entities/event-series.entity';
import { SeriesRegistration } from './entities/series-registration.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RemindersService } from '../reminders/reminders.service';
import { RedisService } from '../redis/redis.service';

describe('SeriesService', () => {
  let service: SeriesService;
  let mockSeriesRepo: any;
  let mockSeriesRegRepo: any;

  beforeEach(async () => {
    mockSeriesRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
    };

    mockSeriesRegRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    const mockEventRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', club_id: 'club-1' }),
    };

    const mockMembershipRepo = {
      findOne: jest.fn().mockImplementation(async (query) => {
        // Return membership if querying for lead role
        if (query?.where?.role === 'lead' || !query?.where?.role) {
          return {
            id: 'member-1',
            role: 'lead',
            club: { id: 'club-1', college_id: 'college-1' },
          };
        }
        return null;
      }),
    };

    const mockRegistrationRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
    };

    const mockConfigService = {
      get: jest.fn().mockReturnValue('mock-value'),
      getOrThrow: jest.fn().mockReturnValue('mock-value'),
    };

    const mockRemindersService = {
      createReminder: jest.fn(),
    };

    const mockRedisService = {
      get: jest.fn(),
      set: jest.fn(),
    };

    const mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue({
        connect: jest.fn().mockResolvedValue(undefined),
        startTransaction: jest.fn().mockResolvedValue(undefined),
        commitTransaction: jest.fn().mockResolvedValue(undefined),
        rollbackTransaction: jest.fn().mockResolvedValue(undefined),
        release: jest.fn().mockResolvedValue(undefined),
        manager: {
          findOne: jest.fn().mockResolvedValue(null),
          save: jest.fn().mockResolvedValue({ id: 'ser-1' }),
          create: jest.fn().mockReturnValue({ id: 'ser-1' }),
        },
      }),
      transaction: jest.fn((callback) =>
        Promise.resolve(
          callback({
            findOne: jest.fn().mockResolvedValue(null),
            save: jest.fn().mockResolvedValue({ id: 'ser-1' }),
            create: jest.fn().mockReturnValue({ id: 'ser-1' }),
          }),
        ),
      ),
    };

    const mockQueue = {
      add: jest.fn().mockResolvedValue({}),
    };

    const mockLogger = {
      error: jest.fn(),
      warn: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeriesService,
        { provide: getRepositoryToken(EventSeries), useValue: mockSeriesRepo },
        {
          provide: getRepositoryToken(SeriesRegistration),
          useValue: mockSeriesRegRepo,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: RemindersService, useValue: mockRemindersService },
        { provide: RedisService, useValue: mockRedisService },
        { provide: getDataSourceToken(), useValue: mockDataSource },
        { provide: getQueueToken('certificates'), useValue: mockQueue },
        { provide: 'PinoLogger:SeriesService', useValue: mockLogger },
      ],
    }).compile();

    service = module.get<SeriesService>(SeriesService);
  });

  describe('createSeries', () => {
    it('should create event series', async () => {
      const now = new Date();
      const futureStart = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 1 day from now
      const endDate = new Date(
        futureStart.getTime() + 30 * 24 * 60 * 60 * 1000,
      ); // 30 days after start
      const createDto = {
        name: 'Monthly Meetup',
        club_id: 'club-1',
        clubId: 'club-1',
        recurrence: {
          type: 'WEEKLY',
          end_date: endDate,
        },
        sessionDurationMinutes: 60,
        firstSessionStart: futureStart,
      };
      mockSeriesRepo.create.mockReturnValue(createDto);
      mockSeriesRepo.save.mockResolvedValue({ id: 'ser-1', ...createDto });
      mockSeriesRepo.findOne.mockResolvedValue({ id: 'ser-1', ...createDto });

      const result = await service.createSeries(createDto as any, 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('findOne', () => {
    it('should find series by id', async () => {
      mockSeriesRepo.findOne.mockResolvedValue({
        id: 'ser-1',
        name: 'Monthly Meetup',
      });

      const result = await service.findOne('ser-1');

      expect(result).toBeDefined();
    });
  });

  describe('getMySeriesRegistrations', () => {
    it('should get user series registrations', async () => {
      mockSeriesRegRepo.find.mockResolvedValue([{ id: 'reg-1' }]);

      const result = await service.getMySeriesRegistrations('user-1');

      expect(result).toBeDefined();
    });
  });
});
