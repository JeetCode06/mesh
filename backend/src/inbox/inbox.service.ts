import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { InboxItem } from './entities/inbox-item.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

export interface InboxMessage {
  kind: string;
  title: string;
  body?: string;
  /** Path in the web app, e.g. /events/<id>. */
  link?: string;
}

/**
 * Tells people about things that concern them: a line in their inbox and,
 * when they have a device registered, a push notification. Never throws;
 * a failed notification must not fail the action that caused it.
 */
@Injectable()
export class InboxService {
  private readonly logger = new Logger(InboxService.name);

  constructor(
    @InjectRepository(InboxItem)
    private readonly items: Repository<InboxItem>,
    private readonly usersService: UsersService,
    private readonly firebase: FirebaseService,
  ) {}

  async notify(
    userIds: string | string[],
    message: InboxMessage,
    options: { push?: boolean } = { push: true },
  ): Promise<void> {
    const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])];
    if (ids.length === 0) return;
    try {
      await this.items.insert(
        ids.map((user_id) => ({
          user_id,
          kind: message.kind,
          title: message.title.slice(0, 200),
          body: message.body ?? null,
          link: message.link ?? null,
        })),
      );
      if (options.push !== false) {
        const tokens = await this.usersService.findFcmTokensForUsers(ids);
        if (tokens.length) {
          await this.firebase.sendToMany(
            tokens,
            message.title,
            message.body ?? '',
            {
              kind: message.kind,
              ...(message.link ? { link: message.link } : {}),
            },
          );
        }
      }
    } catch (err) {
      this.logger.error(`Failed to notify about ${message.kind}`, err as Error);
    }
  }

  async list(userId: string, page = 1, limit = 20) {
    const take = Math.min(Math.max(1, limit), 50);
    const [data, total] = await this.items.findAndCount({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      skip: (Math.max(1, page) - 1) * take,
      take,
    });
    return { data, total, page, totalPages: Math.ceil(total / take) };
  }

  unreadCount(userId: string): Promise<number> {
    return this.items.count({ where: { user_id: userId, read_at: IsNull() } });
  }

  async markRead(userId: string, ids?: string[]): Promise<void> {
    await this.items.update(
      {
        user_id: userId,
        read_at: IsNull(),
        ...(ids?.length ? { id: In(ids) } : {}),
      },
      { read_at: new Date() },
    );
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.items.delete({ id, user_id: userId });
  }
}
