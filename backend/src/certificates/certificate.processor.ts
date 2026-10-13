import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Job } from 'bullmq';
import { randomBytes } from 'crypto';

import { InboxService } from '../inbox/inbox.service';
import { Certificate } from './entities/certificate.entity';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { UploadService } from '../upload/upload.service';
import { EmailService } from '../email/email.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import {
  resolveVariables,
  generateCertificatePdf,
} from './certificate-pdf.helper';

export interface CertificateJobPayload {
  eventId: string;
  registrationIds: string[];
}

// payload for series certificate generation
export interface SeriesCertificateJobPayload {
  seriesId: string;
  eventIds: string[];
  totalSessions: number;
  attendees: number;
  triggeredBy: string;
}

import { EMAIL_CERT_URL_TTL_SECONDS } from './certificates.constants';
import { RegistrationStatus } from '../common/enums/registration-status.enum';

const BATCH_SIZE = 5;

@Processor('certificates', { concurrency: 10 })
export class CertificateProcessor extends WorkerHost {
  private readonly logger = new Logger(CertificateProcessor.name);

  constructor(
    private readonly inbox: InboxService,
    @InjectRepository(Certificate)
    private readonly certRepo: Repository<Certificate>,

    @InjectRepository(CertificateTemplate)
    private readonly templateRepo: Repository<CertificateTemplate>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    private readonly uploadService: UploadService,
    private readonly emailService: EmailService,
    private readonly firebaseService: FirebaseService,
    private readonly usersService: UsersService,
  ) {
    super();
  }

  async process(
    job: Job<CertificateJobPayload | SeriesCertificateJobPayload>,
  ): Promise<void> {
    // route by job name to handle both single-event and series certificates
    if (job.name === 'generate-series-certificates') {
      return this.processSeriesCertificates(
        job as Job<SeriesCertificateJobPayload>,
      );
    }

    // Default: single-event certificate generation
    return this.processEventCertificates(job as Job<CertificateJobPayload>);
  }

  // ── Single-event certificates (existing logic, unchanged) ─────────────────

  private async processEventCertificates(
    job: Job<CertificateJobPayload>,
  ): Promise<void> {
    const { eventId, registrationIds } = job.data;
    this.logger.log(
      `Certificate job ${String(job.id)} — event ${eventId}, ${registrationIds.length} attendees`,
    );

    const template = await this.templateRepo.findOne({
      where: { event: { id: eventId } },
      relations: ['event', 'event.club'],
    });

    if (!template) {
      throw new Error(`No certificate template found for event ${eventId}.`);
    }

    // Templates are stored by Mesh itself, so read them straight from storage.
    const templateImageBuffer = await this.uploadService.getObjectBuffer(
      template.template_image_url,
    );

    let processed = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < registrationIds.length; i += BATCH_SIZE) {
      const batch = registrationIds.slice(i, i + BATCH_SIZE);

      const results = await Promise.allSettled(
        batch.map((registrationId) =>
          this.processSingleRegistration(
            registrationId,
            template,
            templateImageBuffer,
          ),
        ),
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          if (result.value === 'skipped') skipped++;
          else processed++;
        } else {
          failed++;
          this.logger.error(
            `Certificate failed in batch: ${(result.reason as Error).message}`,
            (result.reason as Error).stack,
          );
        }
      }

      await job.updateProgress(
        Math.round(
          ((processed + skipped + failed) / registrationIds.length) * 100,
        ),
      );
    }

    this.logger.log(
      `Job ${String(job.id)} done — processed: ${processed}, skipped: ${skipped}, failed: ${failed}`,
    );

    if (failed > 0) {
      throw new Error(
        `${failed} certificate(s) failed. ${processed} succeeded, ${skipped} skipped.`,
      );
    }
  }

  // ── Series certificates ──────────────────────────────────────────────────

  private async processSeriesCertificates(
    job: Job<SeriesCertificateJobPayload>,
  ): Promise<void> {
    const { seriesId, eventIds, totalSessions } = job.data;
    this.logger.log(
      `Series certificate job ${String(job.id)} — series ${seriesId}, ${totalSessions} sessions`,
    );

    if (eventIds.length === 0) {
      this.logger.warn(`Series ${seriesId} has no events — skipping`);
      return;
    }

    // Find all ATTENDED registrations across the series sessions
    const attendedRegs = await this.registrationRepo.find({
      where: { event_id: In(eventIds), status: RegistrationStatus.ATTENDED },
      relations: ['user', 'user.college', 'event', 'event.club'],
    });

    // Group by user, count how many sessions each user attended
    const userAttendance = new Map<
      string,
      {
        user: (typeof attendedRegs)[0]['user'];
        event: (typeof attendedRegs)[0]['event'];
        sessionsAttended: number;
        registrationIds: string[];
      }
    >();

    for (const reg of attendedRegs) {
      const existing = userAttendance.get(reg.user_id);
      if (existing) {
        existing.sessionsAttended++;
        existing.registrationIds.push(reg.id);
      } else {
        userAttendance.set(reg.user_id, {
          user: reg.user,
          event: reg.event, // use any event for club/college info
          sessionsAttended: 1,
          registrationIds: [reg.id],
        });
      }
    }

    this.logger.log(
      `Series ${seriesId}: ${userAttendance.size} unique attendees found across ${totalSessions} sessions`,
    );

    // Try to find a template from any event in the series
    let template: CertificateTemplate | null = null;
    let templateImageBuffer: Buffer | null = null;

    for (const eid of eventIds) {
      template = await this.templateRepo.findOne({
        where: { event: { id: eid } },
        relations: ['event', 'event.club'],
      });
      if (template) break;
    }

    if (template) {
      templateImageBuffer = await this.uploadService.getObjectBuffer(
        template.template_image_url,
      );
    }

    let processed = 0;
    let failed = 0;

    const entries = Array.from(userAttendance.values());

    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = entries.slice(i, i + BATCH_SIZE);

      const results = await Promise.allSettled(
        batch.map(async (entry) => {
          // Use the first registration ID for the certificate row
          const primaryRegId = entry.registrationIds[0];

          // Skip if certificate already exists for this registration
          const existing = await this.certRepo.findOne({
            where: { registration: { id: primaryRegId } },
          });
          if (existing) return 'skipped';

          const certId = `MESH-${new Date().getFullYear()}-${randomBytes(5).toString('hex').toUpperCase()}`;

          let pdfBuffer: Buffer;

          if (template && templateImageBuffer) {
            // Use the event template with series-specific variables
            const variables = resolveVariables(
              {
                studentName: entry.user.name,
                rollNumber: entry.user.roll_number ?? null,
                eventTitle: `Series: ${entry.event.title} (${entry.sessionsAttended}/${totalSessions} sessions)`,
                eventDate: entry.event.start_time,
                collegeName: entry.user.college?.name,
                clubName: entry.event.club?.name,
                certId,
              },
              template.fields,
            );

            pdfBuffer = await generateCertificatePdf(
              templateImageBuffer,
              template.template_width,
              template.template_height,
              template.fields,
              variables,
            );
          } else {
            // No template — generate a basic text-only PDF

            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const PDFDocument = require('pdfkit') as typeof import('pdfkit');
            pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
              const doc = new PDFDocument({
                size: 'A4',
                layout: 'landscape',
                margin: 50,
              });
              const chunks: Buffer[] = [];
              doc.on('data', (chunk: Buffer) => chunks.push(chunk));
              doc.on('end', () => resolve(Buffer.concat(chunks)));
              doc.on('error', reject);

              doc
                .fontSize(28)
                .font('Helvetica-Bold')
                .text('Certificate of Completion', { align: 'center' });
              doc.moveDown(2);
              doc
                .fontSize(18)
                .font('Helvetica')
                .text(`This certifies that`, { align: 'center' });
              doc.moveDown(1);
              doc
                .fontSize(24)
                .font('Helvetica-Bold')
                .text(entry.user.name, { align: 'center' });
              doc.moveDown(1);
              doc
                .fontSize(16)
                .font('Helvetica')
                .text(
                  `attended ${entry.sessionsAttended} of ${totalSessions} sessions`,
                  { align: 'center' },
                );
              doc.moveDown(0.5);
              doc
                .fontSize(12)
                .text(`Certificate ID: ${certId}`, { align: 'center' });

              doc.end();
            });
          }

          const certificateUrl = await this.uploadService.uploadPdf(
            pdfBuffer,
            `certificate-series-${certId}.pdf`,
          );

          const cert = this.certRepo.create({
            registration: { id: primaryRegId },
            certificate_url: certificateUrl,
            verification_code: certId,
            issued_at: new Date(),
          });
          await this.certRepo.save(cert);

          // Notify the user
          const signedCertUrl = await this.uploadService.getSignedUrl(
            certificateUrl,
            EMAIL_CERT_URL_TTL_SECONDS,
          );

          void this.emailService.sendCertificateReady(entry.user.email, {
            name: entry.user.name,
            eventTitle: `Series completion (${entry.sessionsAttended}/${totalSessions} sessions)`,
            certUrl: signedCertUrl,
          });

          void this.usersService.getFcmToken(entry.user.id).then((token) => {
            if (token) {
              void this.firebaseService.sendToDevice(
                token,
                `Your series certificate is ready! 🎖️`,
                `You completed ${entry.sessionsAttended}/${totalSessions} sessions. Tap to download.`,
                { certId: cert.id, type: 'certificate_ready' },
              );
            }
          });

          return 'processed';
        }),
      );

      for (const result of results) {
        if (result.status === 'fulfilled' && result.value !== 'skipped')
          processed++;
        else if (result.status === 'rejected') {
          failed++;
          this.logger.error(
            `Series cert failed: ${(result.reason as Error).message}`,
          );
        }
      }

      await job.updateProgress(
        Math.round(((processed + failed) / entries.length) * 100),
      );
    }

    this.logger.log(
      `Series job ${String(job.id)} done — processed: ${processed}, failed: ${failed}`,
    );
  }

  // ── Shared: single registration processing ───────────────────────────────

  private async processSingleRegistration(
    registrationId: string,
    template: CertificateTemplate,
    templateImageBuffer: Buffer,
  ): Promise<'processed' | 'skipped'> {
    const existing = await this.certRepo.findOne({
      where: { registration: { id: registrationId } },
    });
    if (existing) return 'skipped';

    const registration = await this.registrationRepo.findOne({
      where: { id: registrationId },
      relations: ['user', 'user.college', 'event', 'event.club'],
    });

    if (!registration) {
      this.logger.warn(`Registration ${registrationId} not found — skipping`);
      return 'skipped';
    }

    const { user, event } = registration;

    const certId = `MESH-${new Date().getFullYear()}-${randomBytes(5).toString('hex').toUpperCase()}`;

    const variables = resolveVariables(
      {
        studentName: user.name,
        rollNumber: user.roll_number ?? null,
        eventTitle: event.title,
        eventDate: event.start_time,
        collegeName: user.college?.name,
        clubName: event.club?.name,
        certId,
      },
      template.fields,
    );

    const pdfBuffer = await generateCertificatePdf(
      templateImageBuffer,
      template.template_width,
      template.template_height,
      template.fields,
      variables,
    );

    const certificateUrl = await this.uploadService.uploadPdf(
      pdfBuffer,
      `certificate-${certId}.pdf`,
    );

    const cert = this.certRepo.create({
      registration: { id: registrationId },
      certificate_url: certificateUrl,
      verification_code: certId,
      issued_at: new Date(),
    });
    await this.certRepo.save(cert);

    void this.inbox.notify(
      user.id,
      {
        kind: 'certificate_ready',
        title: `Your certificate for ${event.title} is ready`,
        body: `Code ${certId}`,
        link: '/profile',
      },
      { push: false },
    );

    const signedCertUrl = await this.uploadService.getSignedUrl(
      certificateUrl,
      EMAIL_CERT_URL_TTL_SECONDS,
    );

    void this.emailService.sendCertificateReady(user.email, {
      name: user.name,
      eventTitle: event.title,
      certUrl: signedCertUrl,
    });

    void this.usersService.getFcmToken(user.id).then((token) => {
      if (token) {
        void this.firebaseService.sendToDevice(
          token,
          `Your certificate is ready! 🎖️`,
          `Your certificate for ${event.title} is available. Tap to download.`,
          { certId: cert.id, type: 'certificate_ready' },
        );
      }
    });

    // do not log user names (PII) in production
    this.logger.log(`${certId} → ${user.id} (${event.title})`);
    return 'processed';
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error): void {
    this.logger.error(
      `🔴 Certificate job ${String(job.id)} permanently failed after ${job.attemptsMade} attempt(s). ` +
        `Error: ${error.message}`,
      error.stack,
    );
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error(`Worker error: ${error.message}`, error.stack);
  }

  @OnWorkerEvent('active')
  onActive(job: Job): void {
    this.logger.log(
      `▶️  Certificate job ${String(job.id)} started (attempt ${job.attemptsMade + 1}/3)`,
    );
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.log(`Certificate job ${String(job.id)} completed successfully`);
  }
}
