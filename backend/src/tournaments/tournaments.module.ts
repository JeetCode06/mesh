import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from '../events/entities/event.entity';
import { Match } from './entities/match.entity';
import { TournamentEntrant } from './entities/tournament-entrant.entity';
import { Tournament } from './entities/tournament.entity';
import { TournamentsController } from './tournaments.controller';
import { TournamentsService } from './tournaments.service';

/** Sports tournaments: knockout brackets and leagues, scored live. */
@Module({
  imports: [
    TypeOrmModule.forFeature([Tournament, TournamentEntrant, Match, Event]),
  ],
  controllers: [TournamentsController],
  providers: [TournamentsService],
})
export class TournamentsModule {}
