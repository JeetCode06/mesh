import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventPhoto } from './entities/event-photo.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';

import { PhotosService } from './photos.service';
import { PhotosController } from './photos.controller';
import { UploadModule } from '../upload/upload.module';

/**
 * PhotosModule — Photo Gallery.
 *
 * Self-contained: owns EventPhoto entity and injects Event + ClubMembership
 * directly for ownership and role checks (avoids circular deps with
 * EventsModule and ClubsModule).
 *
 * UploadModule is imported to access UploadService (S3 upload, signed URLs,
 * deletion). UploadModule.exports = [UploadService] so it flows through.
 */
@Module({
  imports: [
    BillingModule,
    TypeOrmModule.forFeature([
      EventPhoto,
      Event, // for event existence checks + club_id lookup
      ClubMembership, // for assertCanUpload() role checks
    ]),
    UploadModule,
  ],
  controllers: [PhotosController],
  providers: [PhotosService],
  exports: [PhotosService],
})
export class PhotosModule {}
