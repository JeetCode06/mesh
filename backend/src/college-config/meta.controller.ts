import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CollegeConfigService } from './college-config.service';

@ApiTags('meta')
@Controller('meta')
export class MetaController {
  constructor(
    private readonly collegeConfig: CollegeConfigService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Public facts about this deployment, for clients to render',
  })
  getMeta() {
    const c = this.collegeConfig.config;
    return {
      college: {
        name: c.name,
        short_name: c.short_name,
        location: c.location ?? null,
        timezone: c.timezone,
        email_domains: c.email_domains,
      },
      branding: {
        primary_color: c.branding.primary_color ?? null,
        logo_url: c.branding.logo_url ?? null,
      },
      programmes: c.programmes,
      departments: c.departments,
      activity_points: c.activity_points
        ? { minimums: c.activity_points.minimums }
        : null,
      auth: {
        google_client_id:
          (this.configService.get<string>('GOOGLE_CLIENT_ID') ?? '')
            .split(',')[0]
            ?.trim() || null,
        password_enabled:
          this.configService.get<string>('AUTH_PASSWORD_ENABLED', 'true') !==
          'false',
      },
      // AGPL-3.0 §13: users of a hosted copy must be offered its source.
      source_code_url:
        this.configService.get<string>('SOURCE_CODE_URL') || null,
    };
  }
}
