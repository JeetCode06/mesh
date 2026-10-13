import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';

export interface PushSubscription {
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushNotification {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class WebPushService {
  private readonly logger = new Logger(WebPushService.name);
  private isConfigured = false;

  constructor(private readonly configService: ConfigService) {
    this.initializeWebPush();
  }

  private initializeWebPush(): void {
    const publicKey = this.configService.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = this.configService.get<string>('VAPID_PRIVATE_KEY');
    const email =
      this.configService.get<string>('VAPID_EMAIL') ?? 'noreply@mesh.local';

    if (publicKey && privateKey) {
      webpush.setVapidDetails(email, publicKey, privateKey);
      this.isConfigured = true;
      this.logger.log('Web Push initialized with VAPID keys');
    } else {
      this.logger.warn('Web Push not configured - VAPID keys missing');
    }
  }

  async sendNotification(
    subscription: PushSubscription,
    notification: PushNotification,
  ): Promise<void> {
    if (!this.isConfigured) {
      this.logger.warn('Web Push not configured, skipping notification');
      return;
    }

    try {
      const payload = JSON.stringify({
        title: notification.title,
        body: notification.body,
        icon: notification.icon ?? '/icon-192x192.png',
        badge: notification.badge ?? '/badge-72x72.png',
        tag: notification.tag ?? 'notification',
        data: notification.data ?? {},
      });

      await webpush.sendNotification(subscription, payload);
      this.logger.debug(`Notification sent to ${subscription.endpoint}`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as any)?.statusCode;

      // 410 Gone means subscription is no longer valid
      if (code === 410) {
        this.logger.warn(`Subscription expired: ${subscription.endpoint}`);
        throw new Error('Subscription expired');
      }

      this.logger.error(`Failed to send notification: ${message}`, error);
      throw error;
    }
  }

  async sendNotificationToMultiple(
    subscriptions: PushSubscription[],
    notification: PushNotification,
  ): Promise<{ succeeded: number; failed: number }> {
    let succeeded = 0;
    let failed = 0;

    const promises = subscriptions.map((sub) =>
      this.sendNotification(sub, notification)
        .then(() => {
          succeeded++;
        })
        .catch(() => {
          failed++;
        }),
    );

    await Promise.all(promises);
    return { succeeded, failed };
  }
}
