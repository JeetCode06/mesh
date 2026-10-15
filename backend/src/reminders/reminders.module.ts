import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { EventReminder } from './entities/event-reminder.entity';
import { RemindersService } from './reminders.service';
import { ReminderProcessor } from './reminder.processor';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([EventReminder]),
    BullModule.registerQueue({ name: 'reminders' }),
    EmailModule,
    UsersModule,
  ],
  providers: [RemindersService, ReminderProcessor],
  exports: [RemindersService],
})
export class RemindersModule {}
