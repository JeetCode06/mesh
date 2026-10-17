import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { TeamMember } from '../teams/entities/team-member.entity';
import { EmailModule } from '../email/email.module';
import { UploadModule } from '../upload/upload.module';
import { Achievement } from './entities/achievement.entity';
import { Competition } from './entities/competition.entity';
import { Judge } from './entities/judge.entity';
import { Score } from './entities/score.entity';
import { Submission } from './entities/submission.entity';
import { CompetitionsController } from './competitions.controller';
import { CompetitionsService } from './competitions.service';

/** Hackathons and competitions: entries, judging and winners. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Competition,
      Submission,
      Judge,
      Score,
      Achievement,
      Event,
      Registration,
      TeamMember,
    ]),
    EmailModule,
    UploadModule,
  ],
  controllers: [CompetitionsController],
  providers: [CompetitionsService],
  exports: [CompetitionsService],
})
export class CompetitionsModule {}
