jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PollsService } from './polls.service';
import { Poll } from './entities/poll.entity';
import { PollVote } from './entities/poll-vote.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { PollsGateway } from './polls.gateway';

describe('PollsService', () => {
  let service: PollsService;
  let mockPollRepo: any;
  let mockVoteRepo: any;
  let mockEventRepo: any;
  let mockRegistrationRepo: any;
  let mockMembershipRepo: any;
  let mockPollsGateway: any;

  beforeEach(async () => {
    mockPollRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      }),
    };

    mockVoteRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      }),
    };

    mockEventRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'event-1' }),
    };

    mockRegistrationRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'reg-1' }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ role: 'lead' }),
    };

    mockPollsGateway = {
      server: { emit: jest.fn() },
      broadcastPollActivated: jest.fn(),
      broadcastPollDeactivated: jest.fn(),
      broadcastPollClosed: jest.fn(),
    };

    const mockLogger = {
      error: jest.fn(),
      warn: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PollsService,
        { provide: getRepositoryToken(Poll), useValue: mockPollRepo },
        { provide: getRepositoryToken(PollVote), useValue: mockVoteRepo },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        { provide: PollsGateway, useValue: mockPollsGateway },
        { provide: 'PinoLogger:PollsService', useValue: mockLogger },
      ],
    }).compile();
    organiserTesting.membershipRepo = mockMembershipRepo;

    service = module.get<PollsService>(PollsService);
  });

  describe('create', () => {
    it('should create poll', async () => {
      const createDto = { title: 'Test Poll', options: ['A', 'B'] };
      mockPollRepo.create.mockReturnValue(createDto);
      mockPollRepo.save.mockResolvedValue({ id: 'poll-1', ...createDto });

      const result = await service.create(createDto, 'user-1', 'STUDENT');

      expect(result).toBeDefined();
    });
  });

  describe('getPollsForEvent', () => {
    it('should get event polls', async () => {
      mockPollRepo.find.mockResolvedValue([
        { id: 'poll-1', question: 'Q?', options: ['A', 'B'], is_active: true },
      ]);

      const result = await service.getPollsForEvent('event-1', 'user-1');

      expect(result).toHaveLength(1);
      expect(result[0].results.options).toHaveLength(2);
    });
  });

  describe('vote', () => {
    it('should vote on poll', async () => {
      const voteDto = { option_index: 0 };
      mockPollRepo.findOne.mockResolvedValue({
        id: 'poll-1',
        options: ['A', 'B'],
        hasVotedAsInt: 0,
        is_active: true,
      });
      mockVoteRepo.findOne.mockResolvedValue(null);
      mockVoteRepo.create.mockReturnValue(voteDto);
      mockVoteRepo.save.mockResolvedValue({ id: 'vote-1', ...voteDto });

      const result = await service.vote('poll-1', voteDto, 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('activate', () => {
    it('should activate poll', async () => {
      const poll = {
        id: 'poll-1',
        event_id: 'event-1',
        question: 'Test?',
        options: ['A', 'B'],
        is_active: false,
      };
      mockPollRepo.findOne.mockResolvedValue(poll);
      mockPollRepo.save.mockResolvedValue({ ...poll, is_active: true });

      const result = await service.activate('poll-1', 'user-1', 'STUDENT');

      expect(result).toBeDefined();
    });
  });

  describe('deactivate', () => {
    it('should deactivate poll', async () => {
      const poll = {
        id: 'poll-1',
        event_id: 'event-1',
        question: 'Test?',
        options: ['A', 'B'],
        is_active: true,
      };
      mockPollRepo.findOne.mockResolvedValue(poll);
      mockPollRepo.save.mockResolvedValue({ ...poll, is_active: false });

      const result = await service.deactivate('poll-1', 'user-1', 'STUDENT');

      expect(result).toBeDefined();
    });
  });

  describe('getResults', () => {
    it('should get poll results', async () => {
      mockPollRepo.findOne.mockResolvedValue({
        id: 'poll-1',
        options: ['A', 'B'],
        results: [],
      });

      const mockQueryBuilder = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      };

      mockVoteRepo.createQueryBuilder = jest
        .fn()
        .mockReturnValue(mockQueryBuilder);

      const result = await service.getResults('poll-1');

      expect(result).toBeDefined();
    });
  });
});
