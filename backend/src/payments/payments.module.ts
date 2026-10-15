import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { WebhookEvent } from './entities/webhook-event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { RegistrationsModule } from '../registrations/registrations.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([WebhookEvent, Registration, ClubMembership]),
    RegistrationsModule,
    TransactionsModule,
    AuditModule,
  ],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
