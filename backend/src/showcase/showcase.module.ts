import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Achievement } from '../competitions/entities/achievement.entity';
import { ShowcaseController } from './showcase.controller';
import { ShowcaseService } from './showcase.service';

/** Club pages built from blocks, and achievements on club, college and personal pages. */
@Module({
  imports: [TypeOrmModule.forFeature([Club, ClubMembership, Achievement])],
  controllers: [ShowcaseController],
  providers: [ShowcaseService],
})
export class ShowcaseModule {}
