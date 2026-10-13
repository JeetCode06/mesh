import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp = require('sharp') as typeof import('sharp');

import { EventPhoto } from './entities/event-photo.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { UserRole } from '../users/entities/user.entity';
import { UploadService } from '../upload/upload.service';
import { UploadPhotoDto } from './dto/upload-photo.dto';

const MAX_PHOTOS_PER_EVENT = 50;
const THUMBNAIL_WIDTH_PX = 400;
const SIGNED_URL_TTL = 24 * 60 * 60; // 24 hours

/** Roles permitted to upload photos at an event. */
const UPLOAD_ROLES: MembershipRole[] = [
  MembershipRole.VOLUNTEER,
  MembershipRole.LEAD,
  MembershipRole.ADMIN,
];

@Injectable()
export class PhotosService {
  private readonly logger = new Logger(PhotosService.name);

  constructor(
    @InjectRepository(EventPhoto)
    private readonly photoRepo: Repository<EventPhoto>,

    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    private readonly uploadService: UploadService,
  ) {}

  // ── Upload ────────────────────────────────────────────────────────────────

  /**
   * POST /events/:id/photos
   * Validates, uploads (full + thumbnail), and persists a photo.
   * Caller must be a Volunteer, Lead, or Admin of the club that owns the event.
   */
  async uploadPhoto(
    eventId: string,
    file: Express.Multer.File,
    dto: UploadPhotoDto,
    userId: string,
    userRole: string,
  ): Promise<EventPhoto & { photo_url: string; thumbnail_url: string | null }> {
    if (!file) {
      throw new BadRequestException('No photo file provided.');
    }

    const event = await this.findEventOrFail(eventId);
    await this.assertCanUpload(event.club_id, userId, userRole);

    // Enforce per-event cap before touching S3
    const count = await this.photoRepo.count({ where: { event_id: eventId } });
    if (count >= MAX_PHOTOS_PER_EVENT) {
      throw new BadRequestException(
        `This event has reached the maximum of ${MAX_PHOTOS_PER_EVENT} photos.`,
      );
    }

    // Upload full-resolution image.
    // uploadPhoto() in UploadService handles magic byte validation + 10MB limit.
    const fullUrl = await this.uploadService.uploadPhoto(
      file.buffer,
      file.originalname,
      file.mimetype,
      'photos',
    );
    const s3Key = this.uploadService.extractKey(fullUrl);

    // Generate and upload 400px thumbnail.
    // Wrapped in try-catch — a Sharp failure is non-fatal. The photo is still
    // saved without a thumbnail and the client falls back to the full image.
    let thumbnailS3Key: string | null = null;
    try {
      const thumbBuffer = await sharp(file.buffer)
        .resize(THUMBNAIL_WIDTH_PX, undefined, { withoutEnlargement: true })
        .toBuffer();

      const thumbUrl = await this.uploadService.uploadPhoto(
        thumbBuffer,
        `thumb_${file.originalname}`,
        file.mimetype,
        'photos/thumbnails',
      );
      thumbnailS3Key = this.uploadService.extractKey(thumbUrl);
    } catch (err: unknown) {
      this.logger.warn(
        { err, eventId, userId },
        'Thumbnail generation failed — photo saved without thumbnail',
      );
    }

    const photo = this.photoRepo.create({
      event_id: eventId,
      uploaded_by: userId,
      s3_key: s3Key,
      thumbnail_s3_key: thumbnailS3Key,
      caption: dto.caption ?? null,
      taken_at: dto.taken_at ? new Date(dto.taken_at) : null,
    });

    const saved = await this.photoRepo.save(photo);

    const [photoUrl, thumbUrl] = await Promise.all([
      this.uploadService.getSignedUrl(saved.s3_key, SIGNED_URL_TTL),
      saved.thumbnail_s3_key
        ? this.uploadService.getSignedUrl(
            saved.thumbnail_s3_key,
            SIGNED_URL_TTL,
          )
        : Promise.resolve(null),
    ]);

    return { ...saved, photo_url: photoUrl, thumbnail_url: thumbUrl };
  }

  // ── Get ───────────────────────────────────────────────────────────────────

  /**
   * GET /events/:id/photos
   * Returns all photos for an event with 24h pre-signed URLs for both full
   * image and thumbnail.
   *
   * Visibility note: the spec calls for "public after event ends, JWT required
   * before". Currently JWT is required for all callers — this can be relaxed
   * to OptionalJwtAuthGuard in a future iteration once the mobile client's
   * public sharing flow is defined.
   */
  async getPhotos(eventId: string, page: number = 1, limit: number = 50) {
    await this.findEventOrFail(eventId);

    const skip = (page - 1) * limit;
    const [photos, total] = await this.photoRepo.findAndCount({
      where: { event_id: eventId },
      relations: ['uploader'],
      order: { created_at: 'ASC' },
      skip,
      take: limit,
    });

    const data = await Promise.all(
      photos.map(async (photo) => {
        const [photoUrl, thumbUrl] = await Promise.all([
          this.uploadService.getSignedUrl(photo.s3_key, SIGNED_URL_TTL),
          photo.thumbnail_s3_key
            ? this.uploadService.getSignedUrl(
                photo.thumbnail_s3_key,
                SIGNED_URL_TTL,
              )
            : Promise.resolve(null),
        ]);

        // Omit raw S3 keys from response — clients should never see these
        const { s3_key: _s, thumbnail_s3_key: _t, ...rest } = photo;
        return { ...rest, photo_url: photoUrl, thumbnail_url: thumbUrl };
      }),
    );

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  /**
   * DELETE /events/:id/photos/:photoId
   * Deletes a photo from S3 and the database.
   * Caller must be either:
   *  - The user who uploaded the photo, OR
   *  - A Club Lead / Admin of the club that owns the event
   */
  async deletePhoto(
    eventId: string,
    photoId: string,
    userId: string,
    userRole: string,
  ): Promise<void> {
    const photo = await this.photoRepo.findOne({
      where: { id: photoId, event_id: eventId },
    });
    if (!photo) throw new NotFoundException('Photo not found');

    const isUploader = photo.uploaded_by === userId;
    const isPlatformAdmin =
      userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN;

    if (!isUploader && !isPlatformAdmin) {
      // Check if the caller is a club lead
      const event = await this.findEventOrFail(eventId);
      const membership = await this.membershipRepo.findOne({
        where: { club_id: event.club_id, user_id: userId },
      });
      const isClubLead =
        membership?.role === MembershipRole.LEAD ||
        membership?.role === MembershipRole.ADMIN;

      if (!isClubLead) {
        throw new ForbiddenException(
          'Only the uploader or a club lead can delete this photo.',
        );
      }
    }

    // Delete from S3 first — swallows errors internally
    await this.uploadService.deleteFile(photo.s3_key);
    if (photo.thumbnail_s3_key) {
      await this.uploadService.deleteFile(photo.thumbnail_s3_key);
    }

    await this.photoRepo.remove(photo);
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findEventOrFail(eventId: string): Promise<Event> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  /**
   * Asserts the caller has VOLUNTEER, LEAD, or ADMIN membership in the club
   * that owns this event. Platform ADMIN / SUPERADMIN always bypass.
   */
  private async assertCanUpload(
    clubId: string,
    userId: string,
    userRole: string,
  ): Promise<void> {
    if (userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN) {
      return;
    }

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId },
    });

    if (!membership || !UPLOAD_ROLES.includes(membership.role)) {
      throw new ForbiddenException(
        'Only club volunteers, leads, or admins can upload photos.',
      );
    }
  }
}
