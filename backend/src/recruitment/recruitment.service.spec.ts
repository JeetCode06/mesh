import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RecruitmentService } from './recruitment.service';
import { ApplicationPeriod } from './entities/application-period.entity';
import { Application } from './entities/application.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';
import { PinoLogger } from 'nestjs-pino';

describe('RecruitmentService', () => {
  let service: RecruitmentService;
  let mockPeriodRepo: any;
  let mockApplicationRepo: any;
  let mockMembershipRepo: any;
  let mockUsersService: any;
  let mockFirebaseService: any;

  beforeEach(async () => {
    mockPeriodRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    mockApplicationRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ role: 'LEAD' }),
    };

    mockUsersService = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1' }),
    };

    mockFirebaseService = {
      sendToDevice: jest.fn(),
    };

    const mockLogger = {
      warn: jest.fn(),
      error: jest.fn(),
      log: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecruitmentService,
        {
          provide: getRepositoryToken(ApplicationPeriod),
          useValue: mockPeriodRepo,
        },
        {
          provide: getRepositoryToken(Application),
          useValue: mockApplicationRepo,
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        { provide: UsersService, useValue: mockUsersService },
        { provide: FirebaseService, useValue: mockFirebaseService },
        {
          provide: `PinoLogger:${RecruitmentService.name}`,
          useValue: mockLogger,
        },
      ],
    }).compile();

    service = module.get<RecruitmentService>(RecruitmentService);
  });

  describe('createPeriod', () => {
    it('should create recruitment period', async () => {
      const createDto = {
        title: 'Recruitment 2025',
        club_id: 'club-1',
        starts_at: new Date(),
        ends_at: new Date(Date.now() + 86400000),
      };
      mockMembershipRepo.findOne.mockResolvedValue({
        role: 'LEAD',
        club: { id: 'club-1' },
      });
      mockPeriodRepo.create.mockReturnValue(createDto);
      mockPeriodRepo.save.mockResolvedValue({ id: 'rec-1', ...createDto });

      const result = await service.createPeriod(createDto as any, 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('listPeriodsForClub', () => {
    it('should list recruitment periods', async () => {
      mockPeriodRepo.find.mockResolvedValue([{ id: 'rec-1' }]);

      const result = await service.listPeriodsForClub('club-1');

      expect(result).toBeDefined();
    });
  });

  describe('apply', () => {
    it('should apply to period', async () => {
      mockPeriodRepo.findOne.mockResolvedValue({
        id: 'period-1',
        club_id: 'club-1',
        status: 'OPEN',
      });
      mockApplicationRepo.create.mockReturnValue({ id: 'app-1' });
      mockApplicationRepo.save.mockResolvedValue({
        id: 'app-1',
        period_id: 'period-1',
        user_id: 'user-1',
      });

      const result = await service.apply('period-1', 'user-1', {
        answers: [],
      } as any);

      expect(result).toBeDefined();
    });
  });
});
