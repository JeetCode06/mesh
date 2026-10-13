import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bull';
import { RemindersService } from './reminders.service';
import { EventReminder } from './entities/event-reminder.entity';
import { ConfigService } from '@nestjs/config';

describe('RemindersService', () => {
  let service: RemindersService;
  let mockRepo: any;

  beforeEach(async () => {
    mockRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    const mockConfigService = {
      get: jest.fn().mockReturnValue('mock-value'),
      getOrThrow: jest.fn().mockReturnValue('mock-value'),
    };

    const mockQueue = {
      add: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: getRepositoryToken(EventReminder), useValue: mockRepo },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: getQueueToken('reminders'), useValue: mockQueue },
      ],
    }).compile();

    service = module.get<RemindersService>(RemindersService);
  });

  describe('createReminder', () => {
    it('should create reminder', async () => {
      const createDto = { event_id: 'event-1', scheduled_at: new Date() };
      mockRepo.create.mockReturnValue(createDto);
      mockRepo.save.mockResolvedValue({ id: 'rem-1', ...createDto });

      const result = await service.createReminder('user-1', createDto);

      expect(result).toHaveProperty('id');
    });
  });

  describe('getReminders', () => {
    it('should get reminders', async () => {
      mockRepo.find.mockResolvedValue([{ id: 'rem-1' }]);

      const result = await service.getReminders('user-1');

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('deleteReminder', () => {
    it('should delete reminder', async () => {
      mockRepo.delete.mockResolvedValue({ affected: 1 });

      await service.deleteReminder('rem-1');

      expect(mockRepo.delete).toHaveBeenCalledWith('rem-1');
    });
  });
});
