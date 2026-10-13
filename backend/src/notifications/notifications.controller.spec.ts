import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { NotificationsController } from './notifications.controller';
import { NotificationService } from './notification.service';

describe('NotificationsController', () => {
  let controller: NotificationsController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockService = {
      getNotifications: jest.fn().mockResolvedValue([]),
      markAsRead: jest.fn().mockResolvedValue({}),
      deleteNotification: jest.fn().mockResolvedValue({}),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('jwt-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1' }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        { provide: NotificationService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    controller = module.get<NotificationsController>(NotificationsController);
  });

  describe('getNotifications', () => {
    it('should get notifications', async () => {
      const result = await controller.getNotifications({
        user: { id: 'user-1' },
      });
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('markAsRead', () => {
    it('should mark as read', async () => {
      await controller.markAsRead('notif-1', { user: { id: 'user-1' } });
      expect(mockService.markAsRead).toHaveBeenCalled();
    });
  });

  describe('deleteNotification', () => {
    it('should delete notification', async () => {
      await controller.deleteNotification('notif-1', {
        user: { id: 'user-1' },
      });
      expect(mockService.deleteNotification).toHaveBeenCalled();
    });
  });
});
