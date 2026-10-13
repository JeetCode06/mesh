import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RegistrationsService } from './registrations.service';
import { RegistrationsController } from './registrations.controller';
import { EventRegistrationsController } from './event-registrations.controller';
import { Registration } from './entities/registration.entity';
import { Waitlist } from './entities/waitlist.entity';
import { User } from '../users/entities/user.entity';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';
import { FirebaseModule } from '../firebase/firebase.module';
import { RemindersModule } from '../reminders/reminders.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Registration, Waitlist, User]),
    UsersModule,
    EmailModule,
    FirebaseModule,
    RemindersModule,
  ],
  controllers: [RegistrationsController, EventRegistrationsController],
  providers: [RegistrationsService],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
