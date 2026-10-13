import { Controller, Get } from '@nestjs/common';
import { SystemConfigService } from './system-config/system-config.service';

@Controller()
export class AppController {
  constructor(private readonly systemConfigService: SystemConfigService) {}

  @Get()
  getHello(): string {
    return 'Mesh API';
  }

  @Get('system/config')
  async getSystemConfig(): Promise<Record<string, unknown>> {
    const [maintenanceMode, minAppVersion] = await Promise.all([
      this.systemConfigService.isMaintenanceMode(),
      this.systemConfigService.getMinAppVersion(),
    ]);
    return { maintenanceMode, minAppVersion };
  }
}
