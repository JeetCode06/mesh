import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  OnModuleInit,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

import { Certificate } from './entities/certificate.entity';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { Registration } from '../registrations/entities/registration.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UploadService } from '../upload/upload.service';
import {
  CertificateFieldDto,
  CreateTemplateDto,
} from './dto/create-template.dto';
import {
  resolveVariables,
  generateCertificatePdf,
  downloadImageBuffer,
} from './certificate-pdf.helper';
// shared constant — was duplicated locally
import { EMAIL_CERT_URL_TTL_SECONDS } from './certificates.constants';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sizeOf = require('image-size').imageSize as (input: Buffer) => {
  width?: number;
  height?: number;
};

const ALLOWED_TEMPLATE_MIME = ['image/png', 'image/jpeg', 'image/webp'];

@Injectable()
export class CertificatesService
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(CertificatesService.name);

  constructor(
    @InjectRepository(Certificate)
    private readonly certRepo: Repository<Certificate>,

    @InjectRepository(CertificateTemplate)
    private readonly templateRepo: Repository<CertificateTemplate>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(User)
    private readonly userRepo: Repository<User>,

    @InjectQueue('certificates')
    private readonly certificatesQueue: Queue,

    private readonly uploadService: UploadService,
  ) {}

  // ---------------------------------------------------------------------------
  // Lifecycle hooks
  // ---------------------------------------------------------------------------

  onModuleInit(): void {
    void this.certificatesQueue.resume();
    this.certificatesQueue.on('error', (err: Error) => {
      this.logger.error(
        `[certificates queue] Queue-level error: ${err.message}`,
        err.stack,
      );
    });
  }

  /**
   * OnApplicationShutdown — closes the certificates queue on
   * SIGTERM/SIGINT so in-flight jobs drain cleanly before process exit.
   * Errors are swallowed so shutdown is never blocked.
   */
  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(
      `CertificatesService shutting down (signal: ${signal ?? 'unknown'}) — pausing queue`,
    );
    try {
      await this.certificatesQueue.close();
      this.logger.log('Certificates queue closed cleanly.');
    } catch (err: unknown) {
      this.logger.error(
        `Error closing certificates queue during shutdown: ${(err as Error).message}`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Template management
  // ---------------------------------------------------------------------------

  async createTemplate(
    eventId: string,
    file: Express.Multer.File,
    fieldsJson: string,
    userId: string,
  ): Promise<CertificateTemplate> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['club'],
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club.id, userId);

    if (!ALLOWED_TEMPLATE_MIME.includes(file.mimetype)) {
      throw new BadRequestException(
        `Template must be a PNG, JPEG, or WebP image. Got: ${file.mimetype}`,
      );
    }

    let parsedFields: CertificateFieldDto[];
    try {
      parsedFields = JSON.parse(fieldsJson) as CertificateFieldDto[];
    } catch {
      throw new BadRequestException('fields must be a valid JSON array');
    }

    const dto = plainToInstance(CreateTemplateDto, { fields: parsedFields });
    const errors = await validate(dto);
    if (errors.length > 0) {
      throw new BadRequestException(
        errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; '),
      );
    }

    let dimensions: { width?: number; height?: number };
    try {
      dimensions = sizeOf(file.buffer);
    } catch {
      throw new BadRequestException(
        'Could not read image dimensions — ensure the file is a valid PNG, JPEG, or WebP',
      );
    }

    if (!dimensions.width || !dimensions.height) {
      throw new BadRequestException('Could not determine image dimensions');
    }

    const templateImageUrl = await this.uploadService.uploadFile(
      file.buffer,
      file.originalname,
      file.mimetype,
      'certificate-templates',
    );

    const existing = await this.templateRepo.findOne({
      where: { event: { id: eventId } },
    });

    if (existing) {
      existing.template_image_url = templateImageUrl;
      existing.template_width = dimensions.width;
      existing.template_height = dimensions.height;
      existing.fields = parsedFields;
      return this.templateRepo.save(existing);
    }

    const template = this.templateRepo.create({
      event: { id: eventId },
      template_image_url: templateImageUrl,
      template_width: dimensions.width,
      template_height: dimensions.height,
      fields: parsedFields,
    });
    return this.templateRepo.save(template);
  }

  async getTemplate(eventId: string): Promise<CertificateTemplate> {
    const template = await this.templateRepo.findOne({
      where: { event: { id: eventId } },
      relations: ['event'],
    });
    if (!template)
      throw new NotFoundException(
        'No certificate template found for this event',
      );

    template.template_image_url = await this.uploadService.getSignedUrl(
      template.template_image_url,
      300,
    );
    return template;
  }

  async generatePreview(eventId: string, userId: string): Promise<Buffer> {
    const template = await this.templateRepo.findOne({
      where: { event: { id: eventId } },
      relations: ['event', 'event.club'],
    });
    if (!template) throw new NotFoundException('No certificate template found');

    await this.assertClubLead(template.event.club.id, userId);

    const signedUrl = await this.uploadService.getSignedUrl(
      template.template_image_url,
      300,
    );
    const imageBuffer = await downloadImageBuffer(signedUrl);

    const variables = resolveVariables(
      {
        studentName: 'Preview Student',
        rollNumber: 'PREVIEW-001',
        eventTitle: template.event.title,
        eventDate: template.event.start_time,
        collegeName: 'Preview College',
        clubName: template.event.club?.name ?? '',
        certId: 'MESH-PREVIEW-001',
      },
      template.fields,
    );

    return generateCertificatePdf(
      imageBuffer,
      template.template_width,
      template.template_height,
      template.fields,
      variables,
    );
  }

  // ---------------------------------------------------------------------------
  // Generation
  // ---------------------------------------------------------------------------

  /**
   * Queues certificate generation for all attended registrations of an event.
   * Returns a jobId the client can poll via getJobStatus().
   *
   * Named generateForEvent() to match the controller — prior name
   * issueCertificates() caused TS2339 on certificates.controller.ts:111.
   */
  async generateForEvent(
    eventId: string,
    userId: string,
  ): Promise<{ jobId: string }> {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['club'],
    });
    if (!event) throw new NotFoundException('Event not found');

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const isAdmin =
      user.role === UserRole.ADMIN || user.role === UserRole.SUPERADMIN;
    if (!isAdmin) {
      await this.assertClubLead(event.club.id, userId);
    }

    const attendedRegistrations = await this.registrationRepo.find({
      where: { event: { id: eventId }, status: RegistrationStatus.ATTENDED },
      select: ['id'],
    });

    if (attendedRegistrations.length === 0) {
      throw new BadRequestException(
        'No attended registrations found for this event',
      );
    }

    const job = await this.certificatesQueue.add(
      'generate-certificates',
      { eventId, registrationIds: attendedRegistrations.map((r) => r.id) },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    return { jobId: String(job.id) };
  }

  /**
   * Returns the current BullMQ job state and progress.
   * Called by GET /certificates/job/:jobId (controller line 117).
   */
  async getJobStatus(jobId: string): Promise<{
    jobId: string;
    status: string;
    progress: number;
    reason?: string;
  }> {
    const job = await this.certificatesQueue.getJob(jobId);
    if (!job) {
      throw new NotFoundException(
        `Job ${jobId} not found — it may have expired from the queue.`,
      );
    }

    const state = await job.getState(); // 'active' | 'completed' | 'failed' | 'waiting' | 'delayed'
    const progress = typeof job.progress === 'number' ? job.progress : 0;

    return {
      jobId,
      status: state,
      progress,
      ...(state === 'failed' && job.failedReason
        ? { reason: job.failedReason }
        : {}),
    };
  }

  // ---------------------------------------------------------------------------
  // Student profile
  // ---------------------------------------------------------------------------

  async getMyCertificates(userId: string): Promise<Certificate[]> {
    const certs = await this.certRepo.find({
      where: { registration: { user: { id: userId } } },
      relations: ['registration', 'registration.event'],
      order: { issued_at: 'DESC' },
    });

    return Promise.all(
      certs.map(async (cert) => ({
        ...cert,
        certificate_url: await this.uploadService.getSignedUrl(
          cert.certificate_url,
          3600,
        ),
      })),
    ) as Promise<Certificate[]>;
  }

  // ---------------------------------------------------------------------------
  // Authenticated proxy download
  // ---------------------------------------------------------------------------

  /**
   * Validates ownership and returns the bare S3 key for the certificate.
   *
   * Returns a STRING (S3 key) — not a stream. The controller handles
   * streaming by calling uploadService.getObjectStream(s3Key) itself.
   * This matches the controller's usage at line 162:
   *   const s3Key = await this.certificatesService.getCertificateForDownload(...)
   *   await this.uploadService.getObjectStream(s3Key)
   */
  async getCertificateForDownload(
    certId: string,
    userId: string,
  ): Promise<string> {
    const cert = await this.certRepo.findOne({
      where: { id: certId },
      relations: ['registration', 'registration.user'],
    });

    if (!cert) throw new NotFoundException('Certificate not found');
    if (cert.registration.user.id !== userId) {
      throw new ForbiddenException(
        'You can only download your own certificates',
      );
    }

    return this.uploadService.extractKey(cert.certificate_url);
  }

  async getSignedCertificateUrlForEmail(certId: string): Promise<string> {
    const cert = await this.certRepo.findOne({ where: { id: certId } });
    if (!cert) throw new NotFoundException('Certificate not found');
    return this.uploadService.getSignedUrl(
      cert.certificate_url,
      EMAIL_CERT_URL_TTL_SECONDS,
    );
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  // ADMIN and SUPERADMIN users must be able to upload certificate
  // templates and preview certs. createTemplate() and generatePreview() both
  // call this method directly, so the bypass lives here rather than at each
  // call site. userRepo is already injected so no new dependency is needed.
  private async assertClubLead(clubId: string, userId: string): Promise<void> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (user?.role === UserRole.ADMIN || user?.role === UserRole.SUPERADMIN) {
      return;
    }

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId },
    });

    if (
      !membership ||
      (membership.role !== MembershipRole.LEAD &&
        membership.role !== MembershipRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only Club Leads and Club Admins can perform this action',
      );
    }
  }
}
