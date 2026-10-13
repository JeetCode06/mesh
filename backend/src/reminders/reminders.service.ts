import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { EventReminder, ReminderType } from './entities/event-reminder.entity';
import { Registration } from '../registrations/entities/registration.entity';

export interface ReminderJobPayload {
  reminderId: string;
  registrationId: string;
  eventId: string;
  userId: string;
  eventTitle: string;
  eventStartTime: string; // ISO string
  reminderType: ReminderType;
}

// Minimum lead time in ms to bother scheduling a 1-hour reminder.
// If the event starts in less than this, skip the 1-hour job entirely.
const MIN_1H_LEAD_MS = 60 * 60 * 1000; // 1 hour

// Only schedule a 1-day reminder when the event is more than 25 hours away.
// This prevents a student who registers 23h before the event from getting
// both a 1-day and 1-hour reminder within minutes of each other.
const MIN_1D_LEAD_MS = 25 * 60 * 60 * 1000; // 25 hours

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @InjectRepository(EventReminder)
    private readonly reminderRepo: Repository<EventReminder>,

    @InjectQueue('reminders')
    private readonly remindersQueue: Queue,

    private readonly configService: ConfigService,
  ) {}

  /**
   * Schedules 1-hour (and optionally 1-day) BullMQ delayed jobs for a
   * confirmed registration.
   *
   * Called after:
   *   - Free event registration is confirmed in RegistrationsService.create()
   *   - Paid registration is confirmed in RegistrationsService.confirmByOrderId()
   *
   * Idempotent — the UNIQUE constraint on (registration_id, type) means a
   * duplicate call is a no-op (upsert with ignoreDuplicates).
   *
   * @param registration Must have event, user (or at least user_id) loaded.
   */
  async scheduleForRegistration(registration: Registration): Promise<void> {
    const {
      id: registrationId,
      event_id: eventId,
      user_id: userId,
    } = registration;
    const event = registration.event;

    if (!event) {
      this.logger.warn(
        `scheduleForRegistration called for registration ${registrationId} without event relation loaded — skipping`,
      );
      return;
    }

    const now = Date.now();
    const startMs = new Date(event.start_time).getTime();
    const msUntilStart = startMs - now;

    const reminderHours = parseInt(
      this.configService.get<string>('EVENT_REMINDER_HOURS') ?? '1',
      10,
    );
    const reminderOffsetMs = reminderHours * 60 * 60 * 1000;

    const remindersToSchedule: Array<{
      type: ReminderType;
      fireAt: number; // unix ms
      minLead: number;
    }> = [
      {
        type: ReminderType.ONE_HOUR,
        fireAt: startMs - reminderOffsetMs,
        minLead: MIN_1H_LEAD_MS,
      },
      {
        type: ReminderType.ONE_DAY,
        fireAt: startMs - 24 * 60 * 60 * 1000,
        minLead: MIN_1D_LEAD_MS,
      },
    ];

    for (const { type, fireAt, minLead } of remindersToSchedule) {
      // Skip if event is too soon for this reminder type to be meaningful
      if (msUntilStart < minLead) continue;

      // Skip if the fire time is already in the past
      const delay = fireAt - now;
      if (delay <= 0) continue;

      try {
        // Deterministic job ID — safe to call add() again on retry;
        // BullMQ deduplicates by jobId.
        const jobId = `reminder-${registrationId}-${type}`;

        const payload: ReminderJobPayload = {
          reminderId: '', // filled in after DB insert
          registrationId,
          eventId,
          userId,
          eventTitle: event.title,
          eventStartTime: new Date(event.start_time).toISOString(),
          reminderType: type,
        };

        // Persist the reminder row first so the processor can mark sent_at.
        // upsert: if the row already exists (idempotent call), update bullmqJobId.
        const reminder = await this.reminderRepo.upsert(
          {
            eventId,
            registrationId,
            type,
            remindAt: new Date(fireAt),
            bullmqJobId: jobId,
          },
          {
            conflictPaths: ['registrationId', 'type'],
            skipUpdateIfNoValuesChanged: true,
          },
        );

        // Fetch the persisted ID to pass to the processor
        const saved = await this.reminderRepo.findOne({
          where: { registrationId, type },
        });

        if (saved) {
          payload.reminderId = saved.id;

          // cap email retry attempts to prevent spam loops
          await this.remindersQueue.add('send-reminder', payload, {
            delay,
            jobId,
            attempts: 3, // max 3 attempts (1 initial + 2 retries)
            backoff: { type: 'exponential', delay: 30_000 },
            removeOnComplete: { age: 3600 }, // Remove completed jobs after 1 hour
            removeOnFail: { age: 86400 }, // Keep failed jobs for 24 hours for debugging
          });

          this.logger.log(
            `Scheduled ${type} reminder for registration ${registrationId} ` +
              `(fires in ${Math.round(delay / 60_000)}min, jobId: ${jobId})`,
          );
        }
      } catch (err: unknown) {
        // Non-fatal — a failed reminder schedule must never roll back the registration.
        this.logger.error(
          `Failed to schedule ${type} reminder for registration ${registrationId}: ` +
            `${(err as Error).message}`,
        );
      }
    }
  }

  /**
   * Removes pending BullMQ reminder jobs and marks rows as cancelled
   * (sets sent_at = now with a sentinel value) for a cancelled registration.
   *
   * Called before the registration row is deleted in RegistrationsService.remove()
   * so the reminder rows still exist when we query them.
   *
   * Non-fatal — a failed cancellation is logged but never blocks the
   * registration cancellation from proceeding.
   */
  async cancelForRegistration(registrationId: string): Promise<void> {
    try {
      const reminders = await this.reminderRepo.find({
        where: { registrationId },
      });

      for (const reminder of reminders) {
        if (reminder.bullmqJobId) {
          try {
            const job = await this.remindersQueue.getJob(reminder.bullmqJobId);
            if (job) await job.remove();
          } catch (err: unknown) {
            // Job may have already fired or been removed — safe to ignore.
            this.logger.warn(
              `Could not remove reminder job ${reminder.bullmqJobId}: ${(err as Error).message}`,
            );
          }
        }
      }

      // Bulk delete the reminder rows — the CASCADE on the FK would handle
      // this when the registration is deleted, but deleting explicitly here
      // keeps things predictable regardless of FK cascade timing.
      if (reminders.length > 0) {
        await this.reminderRepo.delete({ registrationId });
        this.logger.log(
          `Cancelled ${reminders.length} reminder(s) for registration ${registrationId}`,
        );
      }
    } catch (err: unknown) {
      this.logger.error(
        `Failed to cancel reminders for registration ${registrationId}: ` +
          `${(err as Error).message}`,
      );
    }
  }

  async getReminders(userId: string): Promise<EventReminder[]> {
    return this.reminderRepo.find({
      where: { registration: { user_id: userId } },
      relations: ['registration', 'event'],
      order: { remindAt: 'ASC' },
    });
  }

  async createReminder(userId: string, createDto: any): Promise<EventReminder> {
    const reminder = this.reminderRepo.create(createDto);
    return this.reminderRepo.save(reminder as any);
  }

  async deleteReminder(id: string, userId?: string): Promise<void> {
    if (userId) {
      const reminder = await this.reminderRepo.findOne({
        where: { id, registration: { user_id: userId } },
      });
      if (reminder) {
        await this.reminderRepo.delete(id);
      }
    } else {
      await this.reminderRepo.delete(id);
    }
  }
}
