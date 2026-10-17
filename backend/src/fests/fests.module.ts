import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { Fest } from './entities/fest.entity';
import { FestClub } from './entities/fest-club.entity';
import { FestsService } from './fests.service';
import { FestsController } from './fests.controller';

/** Fests: many events under one name, run by clubs from any college. */
@Module({
  imports: [
    TypeOrmModule.forFeature([Fest, FestClub, Club, ClubMembership, Event]),
  ],
  controllers: [FestsController],
  providers: [FestsService],
  exports: [FestsService],
})
export class FestsModule {}
