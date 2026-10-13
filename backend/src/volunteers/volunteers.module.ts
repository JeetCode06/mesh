import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VolunteersService } from './volunteers.service';
import { VolunteersController } from './volunteers.controller';
import { VolunteerStation } from './entities/volunteer-station.entity';
import { VolunteerAssignment } from './entities/volunteer-assignment.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    BillingModule,
    TypeOrmModule.forFeature([
      VolunteerStation,
      VolunteerAssignment,
      Event,
      ClubMembership,
    ]),
    UsersModule, // provides UsersService (getFcmToken)
    // FirebaseModule is @Global() — no explicit import needed
  ],
  controllers: [VolunteersController],
  providers: [VolunteersService],
})
export class VolunteersModule {}
