import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { College } from '../colleges/entities/college.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { Category } from '../categories/entities/category.entity';
import { VenueBuilding, VenueRoom } from '../venues/entities/venue.entity';
import { CollegeConfigService } from './college-config.service';
import { MetaController } from './meta.controller';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      College,
      ActivityPointRule,
      Category,
      VenueBuilding,
      VenueRoom,
    ]),
  ],
  controllers: [MetaController],
  providers: [CollegeConfigService],
  exports: [CollegeConfigService],
})
export class CollegeConfigModule {}
