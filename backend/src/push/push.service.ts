import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as webpush from 'web-push';
import { PushSubscription } from './entities/push-subscription.entity';
import { SubscribePushDto } from './dto/push-subscription.dto';

export interface PushMessage {
  title: string;
  body?: string;
  /** Path in the web app to open when the notification is clicked. */
  link?: string;
  /** Notifications with the same tag replace each other on the device. */
  tag?: string;
}

/** How long a push service keeps trying to deliver (seconds). */
const PUSH_TTL = 24 * 60 * 60;

/**
 * Browser push notifications (Web Push with VAPID keys). Off unless
 * VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publicKey: string | null;

  constructor(
    @InjectRepository(PushSubscription)
    private readonly subscriptions: Repository<PushSubscription>,
    config: ConfigService,
  ) {
    const publicKey = config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = config.get<string>('VAPID_PRIVATE_KEY');
    if (publicKey && privateKey) {
      const contact = config.get<string>('VAPID_EMAIL') || 'noreply@mesh.local';
      webpush.setVapidDetails(
        contact.includes(':') ? contact : `mailto:${contact}`,
        publicKey,
        privateKey,
      );
      this.publicKey = publicKey;
    } else {
      this.publicKey = null;
      this.logger.log('Browser push is off (no VAPID keys)');
    }
  }

  /** The key browsers subscribe with, or null when push is off. */
  getPublicKey(): string | null {
    return this.publicKey;
  }

  /**
   * Registers this browser for the user. A browser belongs to whoever
   * subscribed from it last, so a shared computer never notifies the
   * previous person.
   */
  async subscribe(
    userId: string,
    dto: SubscribePushDto,
    userAgent?: string,
  ): Promise<void> {
    await this.subscriptions.upsert(
      {
        user_id: userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        user_agent: userAgent?.slice(0, 300) ?? null,
      },
      ['endpoint'],
    );
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    await this.subscriptions.delete({ user_id: userId, endpoint });
  }

  /** Sends to every browser the users registered. Never throws. */
  async send(userIds: string[], message: PushMessage): Promise<void> {
    if (!this.publicKey || userIds.length === 0) return;
    try {
      const targets = await this.subscriptions.find({
        where: { user_id: In(userIds) },
      });
      const payload = JSON.stringify(message);
      await Promise.all(targets.map((sub) => this.deliver(sub, payload)));
    } catch (err) {
      this.logger.error('Failed to send push notifications', err as Error);
    }
  }

  private async deliver(sub: PushSubscription, payload: string) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload,
        { TTL: PUSH_TTL },
      );
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // The browser unsubscribed or the subscription expired.
        await this.subscriptions.delete({ id: sub.id });
      } else {
        this.logger.warn(
          `Push to subscription ${sub.id} failed (${status ?? 'network'})`,
        );
      }
    }
  }
}
