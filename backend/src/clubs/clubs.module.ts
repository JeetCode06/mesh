import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClubsService } from './clubs.service';
import { ClubsController } from './clubs.controller';
import { Club } from './entities/club.entity';
import { ClubMembership } from './entities/club-membership.entity';
import { ClubFollow } from './entities/club-follow.entity';
import { PointDispute } from '../activity-points/entities/point-dispute.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Club,
      ClubMembership,
      ClubFollow,
      PointDispute,
      ActivityPointRule,
    ]),
  ],
  controllers: [ClubsController],
  providers: [ClubsService],
  exports: [ClubsService, TypeOrmModule],
})
export class ClubsModule {}
