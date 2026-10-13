import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScanService } from './scan.service';
import { ScanController } from './scan.controller';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { GuestsModule } from '../guests/guests.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Registration, ClubMembership]),
    GuestsModule, // provides GuestsService (findByQrHash + markAttended)
    AuditModule, // for logging duplicate scan attempts
    // RedisModule is @Global() — no explicit import needed
  ],
  controllers: [ScanController],
  providers: [ScanService],
})
export class ScanModule {}
