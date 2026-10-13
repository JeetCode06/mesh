import { Test, TestingModule } from '@nestjs/testing';
import { PollsController } from './polls.controller';
import { PollsService } from './polls.service';
import { FeatureFlagService } from '../billing/feature-flag.service';

describe('PollsController', () => {
  let controller: PollsController;
  let mockService: any;
  let mockFeatureFlagService: any;

  beforeEach(async () => {
    mockService = {
      create: jest.fn().mockResolvedValue({ id: 'poll-1' }),
      getPollsForEvent: jest.fn().mockResolvedValue([]),
      vote: jest.fn().mockResolvedValue({ id: 'poll-1' }),
      activate: jest.fn().mockResolvedValue({ id: 'poll-1' }),
      deactivate: jest.fn().mockResolvedValue({ id: 'poll-1' }),
      getResults: jest.fn().mockResolvedValue({ results: [] }),
    };

    mockFeatureFlagService = {
      isEnabled: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PollsController],
      providers: [
        { provide: PollsService, useValue: mockService },
        { provide: FeatureFlagService, useValue: mockFeatureFlagService },
      ],
    }).compile();

    controller = module.get<PollsController>(PollsController);
  });

  describe('create', () => {
    it('should create poll', async () => {
      const createDto = { title: 'Test', options: ['A', 'B'] };
      const result = await controller.create(createDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getPollsForEvent', () => {
    it('should get event polls', async () => {
      const result = await controller.getPollsForEvent('event-1', {
        user: { id: 'user-1' },
      });
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('vote', () => {
    it('should cast vote', async () => {
      const voteDto = { option_index: 0 };
      const result = await controller.vote('poll-1', voteDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('activate', () => {
    it('should activate poll', async () => {
      const result = await controller.activate('poll-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('deactivate', () => {
    it('should deactivate poll', async () => {
      const result = await controller.deactivate('poll-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getResults', () => {
    it('should get poll results', async () => {
      const result = await controller.getResults('poll-1');
      expect(result).toBeDefined();
    });
  });
});
