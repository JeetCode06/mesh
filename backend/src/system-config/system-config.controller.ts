import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { SystemConfigService } from './system-config.service';
import { OperatorGuard } from '../operators/operator.guard';
import { IsString, Matches, MaxLength } from 'class-validator';

class SetSystemConfigDto {
  @Matches(/^[a-z][a-z0-9_]{0,63}$/)
  key!: string;

  @IsString()
  @MaxLength(2000)
  value!: string;
}

@Controller('system-config')
export class SystemConfigController {
  constructor(private readonly systemConfigService: SystemConfigService) {}

  // Reads stay public — unauthenticated clients need to check maintenance
  // mode / min app version before they're able to log in.
  @Get()
  async getAllConfigs() {
    return this.systemConfigService.getAllConfigs();
  }

  @Get(':key')
  async getConfig(@Param('key') key: string) {
    return this.systemConfigService.getConfig(key);
  }

  // Writes are for instance operators only.
  @UseGuards(AuthGuard('jwt'), OperatorGuard)
  @Post()
  async setConfig(@Body() configDto: SetSystemConfigDto) {
    return this.systemConfigService.setConfig(configDto.key, configDto.value);
  }
}
