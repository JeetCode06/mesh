import { Test, TestingModule } from '@nestjs/testing';
import { RemindersController } from './reminders.controller';
import { RemindersService } from './reminders.service';

describe('RemindersController', () => {
  let controller: RemindersController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      getReminders: jest.fn().mockResolvedValue([]),
      deleteReminder: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RemindersController],
      providers: [{ provide: RemindersService, useValue: mockService }],
    }).compile();

    controller = module.get<RemindersController>(RemindersController);
  });

  describe('getReminders', () => {
    it('should get reminders', async () => {
      const result = await controller.getReminders({ user: { id: 'user-1' } });
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('deleteReminder', () => {
    it('should delete reminder', async () => {
      await controller.deleteReminder('rem-1', { user: { id: 'user-1' } });
      expect(mockService.deleteReminder).toHaveBeenCalled();
    });
  });
});
