import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { EventReminder } from './entities/event-reminder.entity';
import { RemindersService } from './reminders.service';
import { ReminderProcessor } from './reminder.processor';
import { FirebaseModule } from '../firebase/firebase.module';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PushSubscription } from '../notifications/entities/push-subscription.entity';

@Module({
  imports: [
    BillingModule,
    ConfigModule,
    TypeOrmModule.forFeature([EventReminder, PushSubscription]),
    BullModule.registerQueue({ name: 'reminders' }),
    FirebaseModule,
    EmailModule,
    UsersModule,
    NotificationsModule,
  ],
  providers: [RemindersService, ReminderProcessor],
  exports: [RemindersService],
})
export class RemindersModule {}
