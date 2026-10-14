import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  LibraryTemplate,
  LibraryUse,
} from './entities/library-template.entity';
import { PaperworkKit } from '../paperwork/entities/paperwork-kit.entity';
import { CertificateTemplate } from '../certificates/entities/certificate-template.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UploadModule } from '../upload/upload.module';
import { LibraryService } from './library.service';
import { LibraryController } from './library.controller';

/** The shared template library where clubs reuse each other's work. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      LibraryTemplate,
      LibraryUse,
      PaperworkKit,
      CertificateTemplate,
      Event,
      ClubMembership,
    ]),
    UploadModule,
  ],
  controllers: [LibraryController],
  providers: [LibraryService],
})
export class LibraryModule {}
