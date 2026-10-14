import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LedgerEntry } from './entities/ledger-entry.entity';
import { BudgetLine } from './entities/budget-line.entity';
import { Reimbursement } from './entities/reimbursement.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationsModule } from '../registrations/registrations.module';
import { FundsService } from './funds.service';
import { FundsController } from './funds.controller';

/**
 * Club money without a business account: UPI payments the treasurer
 * checks, the ledger, event budgets and reimbursements.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      LedgerEntry,
      BudgetLine,
      Reimbursement,
      Club,
      ClubMembership,
      Event,
      Registration,
    ]),
    RegistrationsModule,
  ],
  controllers: [FundsController],
  providers: [FundsService],
})
export class FundsModule {}
