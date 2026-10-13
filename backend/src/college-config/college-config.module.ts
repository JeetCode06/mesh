import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { College } from '../colleges/entities/college.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { CollegeConfigService } from './college-config.service';
import { MetaController } from './meta.controller';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([College, ActivityPointRule])],
  controllers: [MetaController],
  providers: [CollegeConfigService],
  exports: [CollegeConfigService],
})
export class CollegeConfigModule {}
