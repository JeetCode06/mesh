import {
  Body,
  Controller,
  Get,
  Post,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { PlatformService, OnboardCollegeDto } from './platform.service';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';

// the documentation previously claimed POST /platform/onboard was
// "Public, rate-limited 5/hr" but @UseGuards(AuthGuard('jwt'), SuperAdminGuard)
// is applied at CLASS level — every endpoint here requires SUPERADMIN auth.
//
// Decision: keep SUPERADMIN-only on all endpoints (option b).
// Rationale: college onboarding is a manual platform-operator action, not a
// self-service flow. No college should be able to onboard itself without a
// SUPERADMIN issuing the JWT. The rate-limit on /onboard is retained as an
// extra safeguard against accidental duplicate onboarding calls.
@ApiTags('Platform')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@Controller('platform')
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Get('colleges')
  @ApiOperation({
    summary: 'List all colleges with subscription status (SUPERADMIN only)',
  })
  getAllColleges(): Promise<unknown> {
    return this.platformService.getAllColleges();
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Cross-college platform analytics (SUPERADMIN only)',
  })
  getAnalytics(): Promise<unknown> {
    return this.platformService.getAnalytics();
  }

  @Get('metrics')
  @ApiOperation({
    summary: 'Lightweight platform-wide counters (SUPERADMIN only)',
  })
  getMetrics(): Promise<unknown> {
    return this.platformService.getMetrics();
  }

  @Get('config')
  @ApiOperation({
    summary: 'Read runtime config (maintenance mode, min app version, etc)',
  })
  getPlatformConfig(): Promise<unknown> {
    return this.platformService.getPlatformConfig();
  }

  @Post('config')
  @ApiOperation({
    summary: 'Upsert one or more runtime config key/value pairs',
  })
  updatePlatformConfig(@Body() config: Record<string, unknown>) {
    return this.platformService.updatePlatformConfig(config);
  }

  @Post('onboard')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({
    summary: 'Onboard a new college with 30-day trial (SUPERADMIN only)',
    description:
      'Creates a college, an ADMIN user, and starts a 30-day TRIAL subscription. ' +
      'Requires a SUPERADMIN JWT — this is a platform-operator action, not self-service.',
  })
  onboard(@Body() dto: OnboardCollegeDto): Promise<unknown> {
    return this.platformService.onboard(dto);
  }
}
