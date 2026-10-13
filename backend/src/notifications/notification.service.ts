import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailService } from '../email/email.service';
import { WebPushService, PushNotification } from './web-push.service';
import { NotificationLog } from './entities/notification-log.entity';
import { PushSubscription } from './entities/push-subscription.entity';

export enum NotificationChannel {
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
  SMS = 'SMS',
  WEBHOOK = 'WEBHOOK',
}

export enum NotificationTemplate {
  // Auth
  VERIFICATION_EMAIL = 'verification_email',
  PASSWORD_RESET = 'password_reset',

  // Registration
  REGISTRATION_CONFIRMED = 'registration_confirmed',
  WAITLIST_PROMOTED = 'waitlist_promoted',
  REGISTRATION_CANCELLED = 'registration_cancelled',

  // Events
  EVENT_REMINDER_1H = 'event_reminder_1h',
  EVENT_REMINDER_1D = 'event_reminder_1d',
  NEW_EVENT = 'new_event',
  EVENT_CANCELLED = 'event_cancelled',

  // Clubs
  CLUB_INVITE = 'club_invite',
  CLUB_ANNOUNCEMENT = 'club_announcement',

  // Teams
  TEAM_INVITE = 'team_invite',
  TEAM_ANNOUNCEMENT = 'team_announcement',

  // Certificates
  CERTIFICATE_READY = 'certificate_ready',

  // Billing
  TRIAL_REMINDER = 'trial_reminder',
  PAYMENT_FAILED = 'payment_failed',
}

export interface NotificationPayload {
  userId: string;
  channels: NotificationChannel[];
  template: NotificationTemplate;
  data: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface NotificationResult {
  notification_id: string;
  channels: {
    [key in NotificationChannel]?: {
      status: 'success' | 'failed' | 'pending';
      message?: string;
      sentAt?: Date;
    };
  };
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectRepository(NotificationLog)
    private readonly notificationLogRepo: Repository<NotificationLog>,
    @InjectRepository(PushSubscription)
    private readonly pushSubscriptionRepo: Repository<PushSubscription>,
    private readonly emailService: EmailService,
    private readonly webPushService: WebPushService,
  ) {}

  async sendNotification(
    payload: NotificationPayload,
  ): Promise<NotificationResult> {
    const notificationId = this.generateNotificationId();
    const result: NotificationResult = {
      notification_id: notificationId,
      channels: {},
    };

    try {
      // Log notification attempt
      const log = this.notificationLogRepo.create({
        notification_id: notificationId,
        user_id: payload.userId,
        template: payload.template,
        channels: payload.channels,
        status: 'PENDING',
        metadata: payload.metadata,
        data: payload.data,
      });
      await this.notificationLogRepo.save(log);

      // Send through each channel
      await Promise.all(
        payload.channels.map((channel) =>
          this.sendViaChannel(channel, payload, result).catch((err) => {
            this.logger.error(
              `Failed to send ${channel} for notification ${notificationId}:`,
              err,
            );
          }),
        ),
      );

      // Update log status
      const allFailed = Object.values(result.channels).every(
        (c) => c?.status === 'failed',
      );
      await this.notificationLogRepo.update(
        { notification_id: notificationId },
        { status: allFailed ? 'FAILED' : 'SUCCESS' },
      );

      return result;
    } catch (error) {
      this.logger.error(
        `Error in sendNotification for ${notificationId}:`,
        error,
      );
      await this.notificationLogRepo.update(
        { notification_id: notificationId },
        { status: 'ERROR' },
      );
      throw error;
    }
  }

  private async sendViaChannel(
    channel: NotificationChannel,
    payload: NotificationPayload,
    result: NotificationResult,
  ): Promise<void> {
    switch (channel) {
      case NotificationChannel.EMAIL:
        await this.sendEmail(payload, result);
        break;

      case NotificationChannel.PUSH:
        await this.sendPushNotification(payload, result);
        break;

      case NotificationChannel.SMS:
        // Future implementation
        result.channels[channel] = {
          status: 'pending',
          message: 'SMS notifications not yet implemented',
        };
        break;

      case NotificationChannel.WEBHOOK:
        // Future implementation
        result.channels[channel] = {
          status: 'pending',
          message: 'Webhook notifications not yet implemented',
        };
        break;

      default:
        throw new Error(`Unknown notification channel: ${channel}`);
    }
  }

  private async sendEmail(
    payload: NotificationPayload,
    result: NotificationResult,
  ): Promise<void> {
    try {
      const { template, data } = payload;

      switch (template) {
        case NotificationTemplate.VERIFICATION_EMAIL:
          await this.emailService.sendVerificationEmail(data.email as string, {
            name: data.name as string,
            otp: data.otp as string,
          });
          break;

        case NotificationTemplate.PASSWORD_RESET:
          await this.emailService.sendPasswordReset(data.email as string, {
            name: data.name as string,
            token: data.token as string,
          });
          break;

        case NotificationTemplate.REGISTRATION_CONFIRMED:
          await this.emailService.sendRegistrationConfirmed(
            data.email as string,
            {
              name: data.name as string,
              eventTitle: data.eventTitle as string,
              eventDate: data.eventDate as string,
              eventVenue: data.eventVenue as string,
              qrCodeUrl: data.qrCodeUrl as string,
            },
          );
          break;

        case NotificationTemplate.EVENT_REMINDER_1H:
        case NotificationTemplate.EVENT_REMINDER_1D:
          await this.emailService.sendEventReminder(data.email as string, {
            name: data.name as string,
            eventTitle: data.eventTitle as string,
            startTime: data.startTime as string,
            label: data.label as string,
          });
          break;

        case NotificationTemplate.TRIAL_REMINDER:
          await this.emailService.sendTrialReminder(data.email as string, {
            collegeName: data.collegeName as string,
            daysLeft: data.daysLeft as number,
            upgradeUrl: data.upgradeUrl as string,
          });
          break;

        case NotificationTemplate.CERTIFICATE_READY:
          await this.emailService.sendCertificateReady(data.email as string, {
            name: data.name as string,
            eventTitle: data.eventTitle as string,
            certUrl: data.certUrl as string,
          });
          break;

        default:
          this.logger.warn(`No email template for ${template}`);
          result.channels[NotificationChannel.EMAIL] = {
            status: 'failed',
            message: `No template implementation for ${template}`,
          };
          return;
      }

      result.channels[NotificationChannel.EMAIL] = {
        status: 'success',
        sentAt: new Date(),
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      result.channels[NotificationChannel.EMAIL] = {
        status: 'failed',
        message: msg,
      };
      throw error;
    }
  }

  private async sendPushNotification(
    payload: NotificationPayload,
    result: NotificationResult,
  ): Promise<void> {
    try {
      const { template, data, userId } = payload;

      // Build push notification from template
      const pushNotif = this.buildPushNotification(template, data);

      // Fetch user's push subscriptions and send notifications
      const subscriptions = await this.pushSubscriptionRepo.find({
        where: {
          user_id: userId,
          is_active: true,
        },
      });

      if (subscriptions.length === 0) {
        // No subscriptions - not an error, just no channels to send to
        this.logger.debug(`No active push subscriptions for user ${userId}`);
        result.channels[NotificationChannel.PUSH] = {
          status: 'pending',
          message: 'No active subscriptions',
        };
        return;
      }

      // Convert entities to WebPushService format
      const webPushSubscriptions = subscriptions.map((sub) => ({
        endpoint: sub.endpoint,
        expirationTime: sub.expiration_time,
        keys: sub.keys,
      }));

      // Send to all subscriptions (WebPushService handles 410 Gone errors)
      const sendResult = await this.webPushService.sendNotificationToMultiple(
        webPushSubscriptions,
        pushNotif,
      );

      // Report result based on successful sends
      result.channels[NotificationChannel.PUSH] = {
        status: sendResult.succeeded > 0 ? 'success' : 'failed',
        sentAt: new Date(),
        message: `Sent to ${sendResult.succeeded}/${subscriptions.length} devices`,
      };

      if (sendResult.succeeded === 0 && subscriptions.length > 0) {
        this.logger.warn(
          `Failed to send push notifications to user ${userId}: all ${subscriptions.length} attempts failed`,
        );
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      result.channels[NotificationChannel.PUSH] = {
        status: 'failed',
        message: msg,
      };
      throw error;
    }
  }

  private buildPushNotification(
    template: NotificationTemplate,
    data: Record<string, unknown>,
  ): PushNotification {
    switch (template) {
      case NotificationTemplate.REGISTRATION_CONFIRMED:
        return {
          title: '✅ Your ticket is confirmed!',
          body: `${data.eventTitle}`,
          tag: 'registration',
          data: { type: 'registration', eventId: data.eventId },
        };

      case NotificationTemplate.EVENT_REMINDER_1H:
        return {
          title: '⏰ Event starting in 1 hour',
          body: `${data.eventTitle} is starting soon!`,
          tag: 'reminder',
          data: { type: 'reminder', eventId: data.eventId },
        };

      case NotificationTemplate.EVENT_REMINDER_1D:
        return {
          title: '📅 Event tomorrow',
          body: `Don't forget: ${data.eventTitle} is tomorrow`,
          tag: 'reminder',
          data: { type: 'reminder', eventId: data.eventId },
        };

      case NotificationTemplate.NEW_EVENT:
        return {
          title: '🎉 New event posted',
          body: `${data.clubName} just posted: ${data.eventTitle}`,
          tag: 'new_event',
          data: { type: 'event', eventId: data.eventId },
        };

      case NotificationTemplate.CERTIFICATE_READY:
        return {
          title: '🎖️ Your certificate is ready',
          body: `Certificate for ${data.eventTitle} is available`,
          tag: 'certificate',
          data: { type: 'certificate', eventId: data.eventId },
        };

      default:
        return {
          title: 'Mesh Notification',
          body: `You have a notification from Mesh`,
          tag: 'notification',
          data: { type: template },
        };
    }
  }

  async getNotificationHistory(
    userId: string,
    limit = 50,
  ): Promise<NotificationLog[]> {
    return this.notificationLogRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      take: limit,
    });
  }

  async getNotifications(userId: string): Promise<NotificationLog[]> {
    return this.notificationLogRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
  }

  async markAsRead(notificationId: string, userId: string): Promise<void> {
    // Note: NotificationLog status tracks delivery (PENDING/SUCCESS/FAILED/ERROR), not read status.
    // This method is a placeholder for read tracking functionality.
    // TODO: Add read_at timestamp column to NotificationLog to track when users read notifications
  }

  async deleteNotification(
    notificationId: string,
    userId: string,
  ): Promise<void> {
    await this.notificationLogRepo.delete({
      notification_id: notificationId,
      user_id: userId,
    });
  }

  // Public sendPush for testing and external use - returns { sent, failed, success }
  async sendPush(
    userIdOrPayload: string | NotificationPayload,
    notification?: any,
  ): Promise<any> {
    // Handle both signatures: public (userId, notification) and private (payload, result)
    if (typeof userIdOrPayload === 'string') {
      // Public signature: sendPush(userId, notification)
      const userId = userIdOrPayload;
      const subscriptions = await this.pushSubscriptionRepo.find({
        where: { user_id: userId, is_active: true },
      });

      if (subscriptions.length === 0) {
        return { sent: 0, failed: 0, success: true };
      }

      try {
        // Map database entities to WebPushService interface
        const mappedSubs = subscriptions.map((sub) => ({
          endpoint: sub.endpoint,
          expirationTime: sub.expiration_time,
          keys: sub.keys,
        }));
        const result = await this.webPushService.sendNotificationToMultiple(
          mappedSubs,
          notification,
        );
        return {
          sent: result.succeeded || 0,
          failed: result.failed || 0,
          success: (result.succeeded || 0) > 0,
        };
      } catch (err) {
        this.logger.error(
          `Failed to send push notifications to user ${userId}:`,
          err,
        );
        return { sent: 0, failed: subscriptions.length, success: false };
      }
    }
    // Note: The private usage (with NotificationPayload) would need different handling
    return { sent: 0, failed: 0, success: false };
  }

  private generateNotificationId(): string {
    return `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
