import { VenuesModule } from '../venues/venues.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { EventsService } from './events.service';
import { EventsController } from './events.controller';
import { Event } from './entities/event.entity';
import { SavedEvent } from './entities/saved-event.entity';
import { EventCohost } from './entities/event-cohost.entity';
import { Club } from '../clubs/entities/club.entity';
import { CohostsService } from './cohosts.service';
import { CohostsController } from './cohosts.controller';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';

import { ClubsModule } from '../clubs/clubs.module';
import { PaymentsModule } from '../payments/payments.module';
import { UploadModule } from '../upload/upload.module';
import { UsersModule } from '../users/users.module';
import { FestsModule } from '../fests/fests.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Event,
      SavedEvent,
      ClubMembership,
      Registration,
      EventCohost,
      Club,
    ]),
    MulterModule.register({ storage: memoryStorage() }),
    ClubsModule,
    PaymentsModule,
    UploadModule,
    UsersModule,
    VenuesModule,
    FestsModule,
  ],
  controllers: [EventsController, CohostsController],
  providers: [EventsService, CohostsService],
  exports: [EventsService],
})
export class EventsModule {}
