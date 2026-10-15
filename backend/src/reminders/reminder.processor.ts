import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bullmq';
import { EventReminder } from './entities/event-reminder.entity';
import { InboxService } from '../inbox/inbox.service';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';
import type { ReminderJobPayload } from './reminders.service';
import { ReminderType } from './entities/event-reminder.entity';

@Processor('reminders', { concurrency: 5 })
export class ReminderProcessor extends WorkerHost {
  private readonly logger = new Logger(ReminderProcessor.name);

  constructor(
    @InjectRepository(EventReminder)
    private readonly reminderRepo: Repository<EventReminder>,

    private readonly inbox: InboxService,
    private readonly emailService: EmailService,
    private readonly usersService: UsersService,
  ) {
    super();
  }

  async process(job: Job<ReminderJobPayload>): Promise<void> {
    const {
      reminderId,
      registrationId,
      userId,
      eventTitle,
      eventStartTime,
      reminderType,
    } = job.data;

    // ── Idempotency check ────────────────────────────────────────────────────
    // BullMQ may retry the job on transient failures. sent_at being non-null
    // means this reminder was already delivered — skip without error so BullMQ
    // marks the job completed rather than retrying forever.
    const reminder = await this.reminderRepo.findOne({
      where: { id: reminderId },
    });
    if (!reminder) {
      this.logger.warn(
        `Reminder row ${reminderId} not found (registration likely cancelled) — skipping`,
      );
      return;
    }
    if (reminder.sentAt) {
      this.logger.log(
        `Reminder ${reminderId} already sent — skipping (idempotency)`,
      );
      return;
    }

    const user = await this.usersService.findOne(userId);
    if (!user) {
      this.logger.warn(
        `User ${userId} not found — skipping reminder ${reminderId}`,
      );
      return;
    }

    const startTime = new Date(eventStartTime);
    const label = reminderType === ReminderType.ONE_HOUR ? '1 hour' : '1 day';
    const pushTitle = `⏰ ${eventTitle} starts in ${label}!`;
    const pushBody =
      reminderType === ReminderType.ONE_HOUR
        ? `${eventTitle} starts in 1 hour. Don't forget your QR ticket!`
        : `${eventTitle} is tomorrow. Make sure you're ready!`;

    let sent = false;

    // ── Inbox (and browser push, where the user turned it on) ────────────────
    await this.inbox.notify(userId, {
      kind: 'event_reminder',
      title: pushTitle,
      body: pushBody,
      link: `/tickets/${registrationId}`,
    });
    sent = true;

    // ── Email ─────────────────────────────────────────────────────────────────
    // Always send email — we don't have per-user email preference yet.
    // TODO: add email_reminders_enabled column to users.
    try {
      await this.emailService.sendEventReminder(user.email, {
        name: user.name,
        eventTitle,
        startTime: startTime.toISOString(),
        label, // "1 hour" or "1 day"
      });
      sent = true;
      // do not log email addresses (PII) in production
      this.logger.log(
        `Email reminder sent to user ${userId} for "${eventTitle}" (${label})`,
      );
    } catch (err: unknown) {
      this.logger.warn(
        `Email reminder failed for ${user.email}: ${(err as Error).message}`,
      );
    }

    // ── Mark sent ────────────────────────────────────────────────────────────
    // Only mark sent_at if at least one channel succeeded. If both failed,
    // BullMQ will retry the job (up to 3 attempts with exponential backoff).
    if (sent) {
      await this.reminderRepo.update(reminderId, { sentAt: new Date() });
    } else {
      throw new Error(
        `All reminder channels failed for registration ${registrationId} (${label}) — will retry`,
      );
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<ReminderJobPayload>, error: Error): void {
    this.logger.error(
      `🔴 Reminder job ${String(job.id)} permanently failed after ${job.attemptsMade} attempt(s). ` +
        `Registration: ${job.data.registrationId} | Type: ${job.data.reminderType} | ` +
        `Error: ${error.message}`,
      error.stack,
    );
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<ReminderJobPayload>): void {
    this.logger.log(
      `Reminder job ${String(job.id)} completed — ` +
        `${job.data.reminderType} for registration ${job.data.registrationId}`,
    );
  }
}
