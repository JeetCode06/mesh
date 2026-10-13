import { Test, TestingModule } from '@nestjs/testing';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';

describe('FeedbackController', () => {
  let controller: FeedbackController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      create: jest.fn().mockResolvedValue({ id: 'fb-1' }),
      findByEvent: jest
        .fn()
        .mockResolvedValue({ data: [], total: 0, page: 1, limit: 20 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [FeedbackController],
      providers: [{ provide: FeedbackService, useValue: mockService }],
    }).compile();

    controller = module.get<FeedbackController>(FeedbackController);
  });

  describe('create', () => {
    it('should submit feedback', async () => {
      const feedbackDto = { event_id: 'event-1', message: 'Great', rating: 5 };
      const result = await controller.create(feedbackDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getEventFeedback', () => {
    it('should get event feedback', async () => {
      const result = await controller.getEventFeedback(
        'event-1',
        { user: { id: 'user-1', role: 'STUDENT', college_id: 'college-1' } },
        '1',
        '20',
      );
      expect(result).toBeDefined();
    });
  });
});
