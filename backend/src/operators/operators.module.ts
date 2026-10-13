import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { AuditModule } from '../audit/audit.module';
import { ClubsModule } from '../clubs/clubs.module';
import { OperatorsService } from './operators.service';
import { OperatorGuard } from './operator.guard';
import { OperatorsController } from './operators.controller';
import { ReportsService } from './reports.service';
import { EventReport } from './entities/event-report.entity';
import { Event } from '../events/entities/event.entity';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([User, EventReport, Event]),
    AuditModule,
    ClubsModule,
  ],
  controllers: [OperatorsController],
  providers: [OperatorsService, OperatorGuard, ReportsService],
  exports: [OperatorsService, OperatorGuard, ReportsService],
})
export class OperatorsModule {}
