import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';

import { CertificatesService } from './certificates.service';
import { CertificatesController } from './certificates.controller';
import { CertificateProcessor } from './certificate.processor';

import { Certificate } from './entities/certificate.entity';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';

import { UploadModule } from '../upload/upload.module';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';
import { FirebaseModule } from '../firebase/firebase.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Certificate,
      CertificateTemplate,
      Registration,
      ClubMembership,
      Event,
      User,
    ]),
    // added defaultJobOptions with 3 attempts and
    // exponential backoff (5s, 10s, 20s). Jobs that exhaust all attempts
    // move to BullMQ's built-in failed set, where they can be inspected
    // and retried via GET/POST /admin/certificates/failed|retry/:jobId.
    BullModule.registerQueue({
      name: 'certificates',
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000, // 5s → 10s → 20s
        },
        removeOnComplete: 100, // keep last 100 completed jobs for audit
        removeOnFail: false, // keep ALL failed jobs so they can be retried
      },
    }),
    UploadModule,
    EmailModule,
    UsersModule,
    FirebaseModule,
  ],
  controllers: [CertificatesController],
  providers: [CertificatesService, CertificateProcessor],
  exports: [CertificatesService],
})
export class CertificatesModule {}
