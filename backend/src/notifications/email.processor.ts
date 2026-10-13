import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { EmailService } from '../email/email.service';

// max retry attempts for failed email jobs
const MAX_EMAIL_RETRIES = 3;

// typed job payloads instead of Job<any, any, string>
interface SendTicketPayload {
  email: string;
  eventName: string;
  qrCodeUrl: string;
}
interface SendWelcomePayload {
  email: string;
  name: string;
}
interface SendCertReadyPayload {
  email: string;
  name: string;
  eventTitle: string;
  certUrl: string;
}
interface SendTrialReminderPayload {
  email: string;
  collegeName: string;
  daysLeft: number;
  upgradeUrl: string;
}

type EmailJobPayload =
  | SendTicketPayload
  | SendWelcomePayload
  | SendCertReadyPayload
  | SendTrialReminderPayload;

@Processor('emails')
export class EmailProcessor extends WorkerHost {
  // use NestJS Logger instead of console.warn
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(private readonly emailService: EmailService) {
    super();
  }

  async process(job: Job<EmailJobPayload>): Promise<void> {
    switch (job.name) {
      case 'send-ticket': {
        const d = job.data as SendTicketPayload;
        await this.emailService.sendTicketEmail(
          d.email,
          d.eventName,
          d.qrCodeUrl,
        );
        break;
      }
      case 'send-welcome': {
        const d = job.data as SendWelcomePayload;
        await this.emailService.sendWelcome(d.email, { name: d.name });
        break;
      }
      case 'send-certificate-ready': {
        const d = job.data as SendCertReadyPayload;
        await this.emailService.sendCertificateReady(d.email, {
          name: d.name,
          eventTitle: d.eventTitle,
          certUrl: d.certUrl,
        });
        break;
      }
      case 'send-trial-reminder': {
        const d = job.data as SendTrialReminderPayload;
        await this.emailService.sendTrialReminder(d.email, {
          collegeName: d.collegeName,
          daysLeft: d.daysLeft,
          upgradeUrl: d.upgradeUrl,
        });
        break;
      }
      default:
        // was console.warn — now uses NestJS Logger
        this.logger.warn(
          `Unknown email job type: "${job.name}" (job id: ${String(job.id)})`,
        );
    }
  }

  // log when email job fails after max retries
  @OnWorkerEvent('failed')
  onFailed(job: Job<EmailJobPayload>, error: Error): void {
    if (job.attemptsMade >= MAX_EMAIL_RETRIES) {
      this.logger.error(
        `Email job "${job.name}" (id: ${String(job.id)}) permanently failed after ${job.attemptsMade} attempts. ` +
          `Error: ${error.message}`,
        error.stack,
      );
    }
  }
}
