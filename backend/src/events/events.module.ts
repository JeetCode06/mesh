// src/events/events.module.ts
// COMPLETE FILE — replaces existing events.module.ts
// Change: added SavedEvent to TypeOrmModule.forFeature

import { VenuesModule } from '../venues/venues.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { EventsService } from './events.service';
import { EventsController } from './events.controller';
import { Event } from './entities/event.entity';
import { SavedEvent } from './entities/saved-event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';

import { ClubsModule } from '../clubs/clubs.module';
import { PaymentsModule } from '../payments/payments.module';
import { UploadModule } from '../upload/upload.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Event, SavedEvent, ClubMembership, Registration]),
    MulterModule.register({ storage: memoryStorage() }),
    ClubsModule,
    PaymentsModule,
    UploadModule,
    UsersModule,
    VenuesModule,
  ],
  controllers: [EventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
