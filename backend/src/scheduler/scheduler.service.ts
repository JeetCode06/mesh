import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { RegistrationsService } from '../registrations/registrations.service';
import { UPIService } from '../payments/upi.service';
import { EmailService } from '../email/email.service';

/**
 * Owns the recurring maintenance jobs that were previously documented as
 * "written but never wired" — no-show transitions, stale pending-payment
 * expiry, and the registered_count drift check. Each underlying method is
 * idempotent and safe to run repeatedly.
 */
@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly registrationsService: RegistrationsService,
    private readonly upiService: UPIService,
    private readonly emailService: EmailService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async handleNoShowTransition(): Promise<void> {
    try {
      await this.registrationsService.markNoShows();
    } catch (err: unknown) {
      this.logger.error('No-show transition job failed', err);
    }
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleStalePendingExpiry(): Promise<void> {
    try {
      await this.registrationsService.expireStalePendingRegistrations();
    } catch (err: unknown) {
      this.logger.error('Stale pending-registration expiry job failed', err);
    }
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleUpiTransactionExpiry(): Promise<void> {
    try {
      const expired = await this.upiService.cleanupExpiredTransactions();
      if (expired > 0) {
        this.logger.log(`Expired ${expired} stale Razorpay-UPI transaction(s)`);
      }
    } catch (err: unknown) {
      this.logger.error('Razorpay-UPI transaction expiry job failed', err);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleRegisteredCountSanityCheck(): Promise<void> {
    try {
      await this.registrationsService.sanityCheckRegisteredCounts();
    } catch (err: unknown) {
      this.logger.error('Registered-count sanity check job failed', err);
    }
  }

  // Daily at 9am — alert club leads when cert_deadline has passed and no
  // certificate template has been uploaded for the event.
  @Cron('0 9 * * *')
  async handleCertDeadlineAlerts(): Promise<void> {
    try {
      const overdueEvents: {
        id: string;
        title: string;
        cert_deadline: Date;
        lead_name: string;
        lead_email: string;
      }[] = await this.dataSource.query(
        `SELECT e.id, e.title, e.cert_deadline, u.name AS lead_name, u.email AS lead_email
         FROM events e
         JOIN club_memberships cm ON cm.club_id = e.club_id AND cm.role IN ('lead', 'admin') AND cm.deleted_at IS NULL
         JOIN users u ON u.id = cm.user_id
         LEFT JOIN certificate_templates ct ON ct.event_id = e.id
         WHERE e.cert_deadline < NOW()
           AND e.cert_deadline > NOW() - INTERVAL '48 hours'
           AND ct.id IS NULL`,
      );

      for (const ev of overdueEvents) {
        await this.emailService.sendEventReminder(ev.lead_email, {
          name: ev.lead_name,
          eventTitle: ev.title,
          startTime: new Date(ev.cert_deadline).toISOString(),
          label: 'Certificate template upload is overdue for this event.',
        });
        this.logger.log(
          `Cert deadline alert sent to ${ev.lead_email} for event "${ev.title}"`,
        );
      }
    } catch (err: unknown) {
      this.logger.error('Cert deadline alert job failed', err);
    }
  }
}
