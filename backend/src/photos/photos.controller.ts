import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Query,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PhotosService } from './photos.service';
import { Event } from '../events/entities/event.entity';
import { UploadPhotoDto } from './dto/upload-photo.dto';

/**
 * Photo Gallery controller.
 *
 * Routes (all under global /api/v1 prefix):
 *   POST   /events/:id/photos              — upload photo    (JWT, Volunteer/Lead/Admin)
 *   GET    /events/:id/photos              — get photos      (JWT)
 *   DELETE /events/:id/photos/:photoId     — delete photo    (JWT, uploader or Lead/Admin)
 *
 * Multipart note: the FileInterceptor binds to field name `photo`.
 * The optional metadata fields (caption, taken_at) are in the request body.
 * fileSize limit is enforced here at the interceptor level (10MB) as the
 * first line of defence; UploadService.uploadPhoto() also validates.
 */
@Controller()
export class PhotosController {
  constructor(
    private readonly photosService: PhotosService,
    @InjectRepository(Event) private readonly eventRepo: Repository<Event>,
  ) {}

  /**
   * POST /events/:id/photos
   * Upload a photo to an event gallery.
   * Requires JWT. Caller must be a Volunteer, Lead, or Admin of the club.
   *
   * Content-Type: multipart/form-data
   * Fields:
   *   photo     (file, required) — jpeg / png / webp, max 10MB
   *   caption   (string, optional)
   *   taken_at  (ISO-8601 string, optional)
   */
  // rate limit photo uploads to prevent storage abuse
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('events/:id/photos')
  @UseGuards(AuthGuard('jwt'))
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB — hard-rejected by multer before service
    }),
  )
  async uploadPhoto(
    @Param('id', ParseUUIDPipe) eventId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadPhotoDto,
    @Req() req: Request,
  ) {
    return this.photosService.uploadPhoto(eventId, file, dto, req.user!.id);
  }

  /**
   * GET /events/:id/photos
   * Returns paginated photos for an event with 24h pre-signed URLs.
   * Requires JWT.
   * add pagination to prevent loading all photos at once
   *
   * Response shape per item:
   *   { id, event_id, uploaded_by, caption, taken_at, created_at,
   *     photo_url (signed), thumbnail_url (signed | null) }
   *
   * S3 keys are never exposed in the response.
   */
  @Get('events/:id/photos')
  @UseGuards(AuthGuard('jwt'))
  async getPhotos(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    // Cap limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.photosService.getPhotos(eventId, Number(page) || 1, safeLimit);
  }

  /**
   * DELETE /events/:id/photos/:photoId
   * Deletes a photo from the gallery and from S3.
   * Requires JWT. Caller must be the uploader or a club Lead/Admin.
   */
  // rate limit photo deletion to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Delete('events/:id/photos/:photoId')
  @UseGuards(AuthGuard('jwt'))
  async deletePhoto(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @Req() req: Request,
  ) {
    await this.photosService.deletePhoto(eventId, photoId, req.user!.id);
    return { message: 'Photo deleted successfully' };
  }
}
