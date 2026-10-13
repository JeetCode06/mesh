import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityPointRule } from './entities/activity-point-rule.entity';
import { PointDispute } from './entities/point-dispute.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { ActivityPointsService } from './activity-points.service';
import { ActivityPointsController } from './activity-points.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ActivityPointRule,
      PointDispute,
      Registration,
      User,
    ]),
  ],
  providers: [ActivityPointsService],
  controllers: [ActivityPointsController],
  exports: [ActivityPointsService],
})
export class ActivityPointsModule {}
