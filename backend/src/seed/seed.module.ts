import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { SeedService } from './seed.service';
import { SeedController } from './seed.controller';
import { College } from '../colleges/entities/college.entity';
import { User } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event } from '../events/entities/event.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { FacultyAdvisor } from '../faculty-advisor/entities/faculty-advisor.entity';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      College,
      User,
      Club,
      ClubMembership,
      Category,
      Event,
      ActivityPointRule,
      FacultyAdvisor,
    ]),
  ],
  controllers: [SeedController],
  providers: [SeedService],
})
export class SeedModule {}
