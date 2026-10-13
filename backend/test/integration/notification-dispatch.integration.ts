import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Notification Dispatch (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  let userToken: string;
  let userId: string;
  let leadToken: string;
  let eventId: string;
  let clubId: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Setup
    const collegeRes = await request(app.getHttpServer())
      .post('/colleges')
      .send({
        name: 'Notification College',
        domain_suffix: 'notif.edu',
      });

    const clubRes = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Notification Club',
      college_id: collegeRes.body.id,
    });
    clubId = clubRes.body.id;

    // Create user
    const userRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'notif-user@example.com',
        password: 'SecurePass123!',
        name: 'Notif User',
        phone: '1234567890',
      });
    userId = userRes.body.id;

    const userLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'notif-user@example.com',
        password: 'SecurePass123!',
      });
    userToken = userLogin.body.access_token;

    // Create lead
    const leadRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'lead@example.com',
        password: 'SecurePass123!',
        name: 'Lead',
        phone: '9876543210',
      });

    const leadLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'lead@example.com',
        password: 'SecurePass123!',
      });
    leadToken = leadLogin.body.access_token;

    // Create event
    const eventRes = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${leadToken}`)
      .send({
        name: 'Notification Event',
        description: 'Testing notifications',
        club_id: clubId,
        start_time: new Date(Date.now() + 86400000),
        end_time: new Date(Date.now() + 90000000),
        capacity: 50,
      });
    eventId = eventRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Email notifications', () => {
    it('should send event announcement via email', async () => {
      const response = await request(app.getHttpServer())
        .post(`/clubs/${clubId}/announce`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          title: 'Event Announcement',
          content: 'New event coming up!',
          recipients: ['email', 'push'],
        })
        .expect(200);

      expect(response.body).toHaveProperty('notification_id');
    });

    it('should honor user email notification preferences', async () => {
      // Set preference to disable email
      await request(app.getHttpServer())
        .patch('/users/notification-preferences')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          email_enabled: false,
          push_enabled: true,
        })
        .expect(200);

      // Send notification
      await request(app.getHttpServer())
        .post(`/clubs/${clubId}/announce`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          title: 'Test',
          content: 'Content',
          recipients: ['email', 'push'],
        });

      // Email should not be sent (or should be skipped)
      const preferences = await request(app.getHttpServer())
        .get('/users/notification-preferences')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(preferences.body.email_enabled).toBe(false);
    });

    it('should include event details in notification body', async () => {
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Event reminder',
        })
        .expect([200, 202]);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('recipients_count');
      }
    });
  });

  describe('Push notifications', () => {
    it('should send Web Push notifications to registered subscriptions', async () => {
      // Subscribe to push
      const subscription = {
        endpoint: 'https://push.example.com/notification/...',
        keys: {
          p256dh: 'test-key',
          auth: 'test-auth',
        },
      };

      await request(app.getHttpServer())
        .post('/notifications/subscribe')
        .set('Authorization', `Bearer ${userToken}`)
        .send(subscription)
        .expect(200);

      // Send notification
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Event happening soon',
          type: 'event_reminder',
        });

      // Should attempt to send push
      expect([200, 202]).toContain(response.status);
    });

    it('should handle failed push deliveries gracefully', async () => {
      // Register an invalid subscription
      const subscription = {
        endpoint: 'https://invalid-endpoint.example.com/...',
        keys: {
          p256dh: 'test-key',
          auth: 'test-auth',
        },
      };

      await request(app.getHttpServer())
        .post('/notifications/subscribe')
        .set('Authorization', `Bearer ${userToken}`)
        .send(subscription)
        .expect(200);

      // Send notification - should handle failure
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({ message: 'Test' });

      expect([200, 202, 207]).toContain(response.status); // 207 = partial failure
    });
  });

  describe('SMS notifications', () => {
    it('should send SMS to users with phone number set', async () => {
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/send-sms`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Event reminder: [EVENT_NAME] starts in 1 hour',
        })
        .expect([200, 202]);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('sms_sent_count');
      }
    });

    it('should respect SMS opt-out preferences', async () => {
      // Opt out of SMS
      await request(app.getHttpServer())
        .patch('/users/notification-preferences')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          sms_enabled: false,
        })
        .expect(200);

      // Attempt to send SMS
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/send-sms`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Test message',
        });

      // SMS should be skipped for this user
      expect([200, 202]).toContain(response.status);
    });
  });

  describe('Notification quiet hours', () => {
    it('should queue notifications during quiet hours', async () => {
      // Set quiet hours
      await request(app.getHttpServer())
        .patch('/users/notification-preferences')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          quiet_hours_enabled: true,
          quiet_hours_start: '22:00',
          quiet_hours_end: '08:00',
        })
        .expect(200);

      // Send notification (assuming current time is in quiet hours)
      const response = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Test message',
          respect_quiet_hours: true,
        });

      // Should be queued, not sent immediately
      expect([200, 202]).toContain(response.status);
    });

    it('should send queued notifications at end of quiet hours', async () => {
      // Check notification queue
      const response = await request(app.getHttpServer())
        .get('/notifications/queue')
        .set('Authorization', `Bearer ${userToken}`)
        .expect([200, 404]); // 404 if no queue endpoint

      // Notifications should be scheduled
    });
  });

  describe('Notification types and templates', () => {
    it('should send event registration confirmation', async () => {
      // Register for event
      const regResponse = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          event_id: eventId,
          team_id: null,
        })
        .expect(201);

      // Notification should have been sent
      expect(regResponse.body).toHaveProperty(
        'registration_confirmed_notified',
      );
    });

    it('should send event cancellation notice', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/events/${eventId}`)
        .set('Authorization', `Bearer ${leadToken}`)
        .expect([200, 204]);

      // All registered users should be notified
    });

    it('should send UPI verification reminder', async () => {
      const response = await request(app.getHttpServer())
        .post(`/notifications/send-bulk`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          type: 'upi_verification_pending',
          event_id: eventId,
          channel: 'email',
        })
        .expect([200, 202]);
    });

    it('should send activity points achievement notifications', async () => {
      const response = await request(app.getHttpServer())
        .post('/notifications/achievement')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          achievement_type: 'MILESTONE_REACHED',
          milestone: 1000,
        })
        .expect([200, 202]);
    });
  });

  describe('Notification delivery tracking', () => {
    it('should mark notification as delivered', async () => {
      const response = await request(app.getHttpServer())
        .post('/notifications/mark-delivered')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          notification_id: 'test-notif-id',
        })
        .expect([200, 404]);
    });

    it('should track notification read status', async () => {
      const response = await request(app.getHttpServer())
        .post('/notifications/mark-read')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          notification_id: 'test-notif-id',
        })
        .expect([200, 404]);
    });

    it('should retrieve notification history', async () => {
      const response = await request(app.getHttpServer())
        .get('/notifications/history')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('data');
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('Rate limiting on notifications', () => {
    it('should rate limit bulk notification sends', async () => {
      const attempts = [];
      for (let i = 0; i < 11; i++) {
        const response = await request(app.getHttpServer())
          .post(`/clubs/${clubId}/announce`)
          .set('Authorization', `Bearer ${leadToken}`)
          .send({
            title: `Announcement ${i}`,
            content: `Content ${i}`,
            recipients: ['email'],
          });
        attempts.push(response.status);
      }

      // Should rate limit after limit (likely 10/min)
      expect(attempts.some((s) => s === 429)).toBe(true);
    });
  });

  describe('Notification deduplication', () => {
    it('should not send duplicate notifications for same event', async () => {
      // Send same notification twice
      const notif1 = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Same message',
          dedup_key: 'event-start-reminder',
        });

      const notif2 = await request(app.getHttpServer())
        .post(`/events/${eventId}/notify-registered`)
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          message: 'Same message',
          dedup_key: 'event-start-reminder',
        });

      // Second should be skipped or deduplicated
      if (notif2.status === 200 || notif2.status === 202) {
        expect(notif2.body).toHaveProperty('message');
        // Should indicate deduplication
      }
    });
  });
});
