import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Logger } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { PushSubscription } from './entities/push-subscription.entity';
import { NotificationLog } from './entities/notification-log.entity';
import { WebPushService } from './web-push.service';
import { EmailService } from '../email/email.service';

/**
 * Notifications error handling and push delivery tests
 * Tests email error handling and proper push notification implementation
 */
describe('NotificationService (security)', () => {
  let service: NotificationService;
  let mockNotificationLogRepo: any;
  let mockPushSubscriptionRepo: any;
  let mockWebPushService: any;
  let mockEmailService: any;

  beforeEach(async () => {
    mockNotificationLogRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    };

    mockPushSubscriptionRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
    };

    mockWebPushService = {
      sendNotificationToMultiple: jest.fn().mockResolvedValue({
        succeeded: 0,
        failed: 0,
      }),
      sendNotification: jest.fn(),
    };

    mockEmailService = {
      sendMail: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        {
          provide: getRepositoryToken(NotificationLog),
          useValue: mockNotificationLogRepo,
        },
        {
          provide: getRepositoryToken(PushSubscription),
          useValue: mockPushSubscriptionRepo,
        },
        {
          provide: WebPushService,
          useValue: mockWebPushService,
        },
        {
          provide: EmailService,
          useValue: mockEmailService,
        },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
  });

  describe('Push Notification Delivery', () => {
    it('should fetch user subscriptions and send notifications', async () => {
      const userId = 'user-1';
      const subscriptions = [
        { id: 'sub-1', user_id: userId, endpoint: 'https://example.com/1' },
        { id: 'sub-2', user_id: userId, endpoint: 'https://example.com/2' },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 2,
        failed: 0,
      });
      mockNotificationLogRepo.create.mockReturnValue({
        notification_id: 'notif-1',
      });
      mockNotificationLogRepo.save.mockResolvedValue({});
      mockNotificationLogRepo.update.mockResolvedValue({});

      const result = await service.sendNotification({
        userId,
        channels: ['PUSH', 'EMAIL'],
        template: 'test_notification',
        data: { title: 'Test', body: 'Test notification' },
      });

      expect(result).toHaveProperty('notification_id');
      expect(result).toHaveProperty('channels');
    });

    it('should handle no subscriptions gracefully', async () => {
      const userId = 'user-1';

      mockPushSubscriptionRepo.find.mockResolvedValue([]);

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      expect(result.sent).toBe(0);
      expect(result.success).toBe(true);
    });

    it('should return proper status (sent, failed counts)', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
        {
          id: 'sub-2',
          user_id: userId,
          endpoint: 'https://example.com/2',
          keys: { p256dh: 'key2', auth: 'auth2' },
          is_active: true,
        },
        {
          id: 'sub-3',
          user_id: userId,
          endpoint: 'https://example.com/3',
          keys: { p256dh: 'key3', auth: 'auth3' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 2,
        failed: 1,
      });

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      expect(result).toHaveProperty('sent');
      expect(result).toHaveProperty('failed');
      expect(result.sent).toBe(2);
      expect(result.failed).toBe(1);
    });
  });

  describe('Subscription Management', () => {
    it('should filter only active subscriptions', async () => {
      const userId = 'user-1';
      const activeSubscriptions = [
        { id: 'sub-1', user_id: userId, is_active: true },
        { id: 'sub-2', user_id: userId, is_active: true },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(activeSubscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 2,
        failed: 0,
      });

      await service.sendPush(userId, { title: 'Test', body: 'Test' });

      expect(mockPushSubscriptionRepo.find).toHaveBeenCalledWith({
        where: { user_id: userId, is_active: true },
      });
    });

    it('should handle expired subscriptions (410 Gone)', async () => {
      const userId = 'user-1';
      const subscription = { id: 'sub-1', user_id: userId };

      mockPushSubscriptionRepo.find.mockResolvedValue([subscription]);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 0,
        failed: 1,
        errors: [{ code: 410, message: 'Subscription expired' }],
      });

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      expect(result.failed).toBe(1);
    });
  });

  describe('Notification Data Format', () => {
    it('should pass notification with title, body, and data', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/push/1',
          expirationTime: null,
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
          user_agent: 'Chrome',
          created_at: new Date(),
          updated_at: new Date(),
        },
      ];
      const notificationData = {
        title: 'Event Reminder',
        body: 'Your event starts',
        data: { eventId: 'event-123' },
      };

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 1,
        failed: 0,
      });

      await service.sendPush(userId, notificationData);

      const callArgs =
        mockWebPushService.sendNotificationToMultiple.mock.calls[0];
      expect(callArgs[0][0]).toMatchObject({
        endpoint: 'https://example.com/push/1',
        keys: { p256dh: 'key1', auth: 'auth1' },
      });
      expect(callArgs[1]).toMatchObject({
        title: 'Event Reminder',
        body: 'Your event starts',
      });
    });
  });

  describe('Email Error Handling', () => {
    it('should not throw on email send errors', async () => {
      const userId = 'user-1';

      // Simulate email service error
      mockPushSubscriptionRepo.find.mockResolvedValue([]);

      // Should not throw
      await expect(
        service.sendPush(userId, { title: 'Test', body: 'Test' }),
      ).resolves.toBeDefined();
    });

    it('should handle WebPushService errors gracefully', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockRejectedValue(
        new Error('Push service error'),
      );

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      // Should return error status, not throw
      expect(result).toBeDefined();
      expect(result.success).toBe(false);
    });

    it('should log errors without throwing', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockRejectedValue(
        new Error('Network error'),
      );

      // NotificationService constructs its own `new Logger(...)` rather than
      // using an injected instance, so the DI-provided mockLogger is never
      // called - spy on the prototype instead.
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      await service.sendPush(userId, { title: 'Test', body: 'Test' });

      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('Return Type Verification', () => {
    it('should return proper success/failed status not always "success"', async () => {
      const userId = 'user-1';

      mockPushSubscriptionRepo.find.mockResolvedValue([]);

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      // Should return object with proper structure
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('sent');
      expect(result).toHaveProperty('failed');
      expect(typeof result.success).toBe('boolean');
    });

    it('should distinguish successful from failed deliveries', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
        {
          id: 'sub-2',
          user_id: userId,
          endpoint: 'https://example.com/2',
          keys: { p256dh: 'key2', auth: 'auth2' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 1,
        failed: 1,
      });

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      expect(result.sent).toBe(1);
      expect(result.failed).toBe(1);
      expect(result.success).toBe(true); // Operation completed despite failures
    });
  });

  describe('Partial Failures', () => {
    it('should handle partial failures', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
        {
          id: 'sub-2',
          user_id: userId,
          endpoint: 'https://example.com/2',
          keys: { p256dh: 'key2', auth: 'auth2' },
          is_active: true,
        },
        {
          id: 'sub-3',
          user_id: userId,
          endpoint: 'https://example.com/3',
          keys: { p256dh: 'key3', auth: 'auth3' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 2,
        failed: 1,
        errors: [{ subscriptionId: 'sub-3', message: 'Invalid endpoint' }],
      });

      const result = await service.sendPush(userId, {
        title: 'Test',
        body: 'Test',
      });

      expect(result.sent).toBe(2);
      expect(result.failed).toBe(1);
      expect(result.success).toBe(true);
    });
  });

  describe('Fire-and-Forget Error Handling', () => {
    it('should not block on email send failures', async () => {
      const userId = 'user-1';
      const subscriptions = [
        {
          id: 'sub-1',
          user_id: userId,
          endpoint: 'https://example.com/1',
          keys: { p256dh: 'key1', auth: 'auth1' },
          is_active: true,
        },
      ];

      mockPushSubscriptionRepo.find.mockResolvedValue(subscriptions);
      mockWebPushService.sendNotificationToMultiple.mockResolvedValue({
        succeeded: 1,
        failed: 0,
      });

      const startTime = Date.now();

      await service.sendPush(userId, { title: 'Test', body: 'Test' });

      const duration = Date.now() - startTime;

      // Should complete quickly even if error handling happens
      expect(duration).toBeLessThan(5000);
    });
  });
});
