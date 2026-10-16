import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { Category } from '../categories/entities/category.entity';
import { User } from '../users/entities/user.entity';
import { VenueBuilding, VenueRoom } from '../venues/entities/venue.entity';
import { College } from './entities/college.entity';
import { CollegeDomain } from './entities/college-domain.entity';
import { CollegesService } from './colleges.service';
import { CollegesController } from './colleges.controller';
import { MetaController } from './meta.controller';

/** The colleges on this Mesh; every module can ask which college applies. */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      College,
      CollegeDomain,
      ActivityPointRule,
      Category,
      VenueBuilding,
      VenueRoom,
      User,
    ]),
  ],
  controllers: [MetaController, CollegesController],
  providers: [CollegesService],
  exports: [CollegesService],
})
export class CollegesModule {}
