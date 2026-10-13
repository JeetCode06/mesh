import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { AuditModule } from '../audit/audit.module';
import { ClubsModule } from '../clubs/clubs.module';
import { OperatorsService } from './operators.service';
import { OperatorGuard } from './operator.guard';
import { OperatorsController } from './operators.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([User]), AuditModule, ClubsModule],
  controllers: [OperatorsController],
  providers: [OperatorsService, OperatorGuard],
  exports: [OperatorsService, OperatorGuard],
})
export class OperatorsModule {}
