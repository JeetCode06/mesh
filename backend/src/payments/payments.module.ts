import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentsService } from './payments.service';
import { UPIService } from './upi.service';
import { PaymentsController } from './payments.controller';
import { WebhookEvent } from './entities/webhook-event.entity';
import { UPITransaction } from './entities/upi-transaction.entity';
import { RegistrationsModule } from '../registrations/registrations.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([WebhookEvent, UPITransaction]),
    RegistrationsModule,
    TransactionsModule,
    AuditModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService, UPIService],
  exports: [PaymentsService, UPIService],
})
export class PaymentsModule {}
