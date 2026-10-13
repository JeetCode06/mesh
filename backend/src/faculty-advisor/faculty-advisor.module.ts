import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FacultyAdvisor } from './entities/faculty-advisor.entity';
import { PointDispute } from '../activity-points/entities/point-dispute.entity';
import { User } from '../users/entities/user.entity';
import { FacultyAdvisorService } from './faculty-advisor.service';
import { FacultyAdvisorController } from './faculty-advisor.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([FacultyAdvisor, PointDispute, User]),
    AuditModule,
  ],
  providers: [FacultyAdvisorService],
  controllers: [FacultyAdvisorController],
  exports: [FacultyAdvisorService],
})
export class FacultyAdvisorModule {}
