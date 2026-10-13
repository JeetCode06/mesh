import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { RegistrationsModule } from '../registrations/registrations.module';
import { PaymentsModule } from '../payments/payments.module';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [RegistrationsModule, PaymentsModule, EmailModule],
  providers: [SchedulerService],
})
export class SchedulerModule {}
