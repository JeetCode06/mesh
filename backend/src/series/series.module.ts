import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';

import { EventSeries } from './entities/event-series.entity';
import { SeriesRegistration } from './entities/series-registration.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';

import { SeriesService } from './series.service';
import { SeriesController } from './series.controller';

import { RemindersModule } from '../reminders/reminders.module';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';
import { FirebaseModule } from '../firebase/firebase.module';

/**
 * SeriesModule — Event Series / Recurring Events.
 *
 * Self-contained: owns EventSeries + SeriesRegistration entities and injects
 * Event, ClubMembership, Registration directly for all business logic.
 *
 * RedisService is @Global — injected in SeriesService without importing RedisModule.
 * FirebaseModule is @Global but explicitly imported per the project convention
 * established in RemindersModule and RegistrationsModule.
 */
@Module({
  imports: [
    BillingModule,
    ConfigModule,
    TypeOrmModule.forFeature([
      EventSeries,
      SeriesRegistration,
      Event, // for child event generation and session queries
      ClubMembership, // for assertSeriesLead() role checks
      Registration, // for per-session registration creation and cancellation
    ]),
    // register the certificates queue so SeriesService can inject
    // it via @InjectQueue('certificates') to queue series certificate jobs.
    BullModule.registerQueue({ name: 'certificates' }),
    RemindersModule, // provides RemindersService for post-commit reminder scheduling
    UsersModule, // provides UsersService (getFcmToken etc.)
    EmailModule,
    FirebaseModule,
  ],
  controllers: [SeriesController],
  providers: [SeriesService],
  exports: [SeriesService],
})
export class SeriesModule {}
