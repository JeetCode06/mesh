import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemConfig } from './entities/system-config.entity';
import { SystemConfigService } from './system-config.service';

/**
 * SystemConfigModule
 *
 * Provides DB-backed key/value configuration that replaces hardcoded values
 * in app.controller.ts (maintenance_mode, min_app_version).
 *
 * To use in another module:
 *   imports: [SystemConfigModule]
 *   // then inject SystemConfigService
 *
 * This module is imported in AppModule, so the service is available
 * application-wide.
 */
@Module({
  imports: [TypeOrmModule.forFeature([SystemConfig])],
  providers: [SystemConfigService],
  exports: [SystemConfigService],
})
export class SystemConfigModule {}
