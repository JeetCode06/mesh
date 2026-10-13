import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaperworkKit } from './entities/paperwork-kit.entity';
import { EventPaperwork } from './entities/event-paperwork.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { User } from '../users/entities/user.entity';
import { PaperworkService } from './paperwork.service';
import { PaperworkController } from './paperwork.controller';

/**
 * The paperwork tracker: the signatures each event needs, who is chasing
 * them, printable letters, signed scans and reminders. Faculty never use
 * Mesh; this only organises the club's side of the running around.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      PaperworkKit,
      EventPaperwork,
      Event,
      ClubMembership,
      User,
    ]),
  ],
  controllers: [PaperworkController],
  providers: [PaperworkService],
})
export class PaperworkModule {}
