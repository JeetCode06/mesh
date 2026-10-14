jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FeedbackService } from './feedback.service';
import { Feedback } from './entities/feedback.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';

describe('FeedbackService', () => {
  let service: FeedbackService;
  let mockFeedbackRepo: any;
  let mockRegistrationRepo: any;
  let mockEventRepo: any;
  let mockMembershipRepo: any;

  beforeEach(async () => {
    mockFeedbackRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      save: jest.fn(),
      create: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([{ rating: 5, count: '2' }]),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
        getRawOne: jest.fn().mockResolvedValue({ avg: '4.5' }),
      }),
    };

    mockRegistrationRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };

    mockEventRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', college_id: 'college-1' }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ role: 'lead' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeedbackService,
        { provide: getRepositoryToken(Feedback), useValue: mockFeedbackRepo },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
      ],
    }).compile();
    organiserTesting.membershipRepo = mockMembershipRepo;

    service = module.get<FeedbackService>(FeedbackService);
  });

  describe('create', () => {
    it('should create feedback', async () => {
      const feedbackDto = {
        message: 'Great event',
        rating: 5,
        event_id: 'event-1',
      };
      const user = { id: 'user-1', college_id: 'college-1' };

      // Mock that user has a registration for the event
      mockRegistrationRepo.findOne.mockResolvedValue({
        id: 'reg-1',
        user_id: 'user-1',
        event_id: 'event-1',
      });
      mockFeedbackRepo.create.mockReturnValue(feedbackDto);
      mockFeedbackRepo.save.mockResolvedValue({ id: 'fb-1', ...feedbackDto });

      const result = await service.create(feedbackDto, user);

      expect(result).toHaveProperty('id');
    });
  });

  describe('findByEvent', () => {
    it('should find feedback by event', async () => {
      const feedback = {
        id: 'fb-1',
        rating: 5,
        comment: 'Great event',
        created_at: new Date(),
        user: { id: 'user-1', name: 'John Doe' },
      };
      mockFeedbackRepo.findAndCount = jest
        .fn()
        .mockResolvedValue([[feedback], 1]);

      const result = await service.findByEvent(
        'event-1',
        1,
        20,
        'user-1',
        'STUDENT',
        'college-1',
      );

      expect(result).toBeDefined();
      expect(result).toHaveProperty('feedbacks');
    });
  });
});
