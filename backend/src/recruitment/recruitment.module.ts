import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';

import { ApplicationPeriod } from './entities/application-period.entity';
import { Application } from './entities/application.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';

import { RecruitmentService } from './recruitment.service';
import { RecruitmentController } from './recruitment.controller';

import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';

/**
 * RecruitmentModule — club recruitment & applications.
 *
 * Self-contained: owns ApplicationPeriod + Application entities and injects
 * ClubMembership directly for lead-role assertions (avoids circular dependency
 * with ClubsModule while keeping the query local).
 *
 * FirebaseModule is @Global() but explicitly imported here to match the
 * project convention established in RemindersModule.
 */
@Module({
  imports: [
    BillingModule,
    ConfigModule,
    TypeOrmModule.forFeature([
      ApplicationPeriod,
      Application,
      ClubMembership, // for assertClubLead() in RecruitmentService
    ]),
    FirebaseModule,
    UsersModule, // provides UsersService.getFcmToken()
  ],
  controllers: [RecruitmentController],
  providers: [RecruitmentService],
  exports: [RecruitmentService],
})
export class RecruitmentModule {}
