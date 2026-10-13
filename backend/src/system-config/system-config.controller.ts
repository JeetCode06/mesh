import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request as ExpressRequest } from 'express';
import { SystemConfigService } from './system-config.service';
import { OperatorGuard } from '../operators/operator.guard';

@Controller('system-config')
export class SystemConfigController {
  constructor(private readonly systemConfigService: SystemConfigService) {}

  // Reads stay public — unauthenticated clients need to check maintenance
  // mode / min app version before they're able to log in.
  @Get()
  async getAllConfigs(@Req() req: ExpressRequest) {
    return this.systemConfigService.getAllConfigs();
  }

  @Get(':key')
  async getConfig(@Param('key') key: string, @Req() req: ExpressRequest) {
    return this.systemConfigService.getConfig(key);
  }

  // Writes are SUPERADMIN-only — this previously had no guard at all,
  // letting anyone flip maintenance_mode or downgrade min_app_version.
  @UseGuards(AuthGuard('jwt'), OperatorGuard)
  @Post()
  async setConfig(@Body() configDto: any, @Req() req: ExpressRequest) {
    return this.systemConfigService.setConfig(configDto.key, configDto.value);
  }
}
