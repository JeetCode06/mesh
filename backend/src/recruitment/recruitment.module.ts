import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ApplicationPeriod } from './entities/application-period.entity';
import { Application } from './entities/application.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Club } from '../clubs/entities/club.entity';

import { RecruitmentService } from './recruitment.service';
import { RecruitmentController } from './recruitment.controller';

/**
 * Club recruitment: rounds with an application form, applications, and the
 * review board. Accepting an applicant makes them a member.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApplicationPeriod,
      Application,
      ClubMembership,
      Club,
    ]),
  ],
  controllers: [RecruitmentController],
  providers: [RecruitmentService],
  exports: [RecruitmentService],
})
export class RecruitmentModule {}
