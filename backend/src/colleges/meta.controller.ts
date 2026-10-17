import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { CollegeProfile, CollegesService } from './colleges.service';
import { TERMS_VERSION } from '../legal/terms';

@ApiTags('meta')
@Controller('meta')
export class MetaController {
  constructor(
    private readonly colleges: CollegesService,
    private readonly configService: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /**
   * How this Mesh signs people in, plus the college the web app should show:
   * the viewer's own, or for someone signed out, the college the server was
   * set up with (if any).
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Public facts for clients to render' })
  async getMeta(@Req() req: Request) {
    const college = await this.viewerCollege(req.user?.id);
    return {
      college: college
        ? {
            id: college.id,
            slug: college.slug,
            name: college.name,
            short_name: college.short_name,
            timezone: college.timezone,
            email_domains: college.email_domains,
            is_verified: college.is_verified,
          }
        : null,
      programmes: college?.programmes ?? {},
      departments: college?.departments ?? {},
      activity_points: college?.activity_points
        ? { minimums: college.activity_points.minimums }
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
      // People agree to this version; the web app asks again when it changes.
      terms_version: TERMS_VERSION,
      // Who runs this Mesh, for the privacy policy and complaints.
      operator: {
        name: this.configService.get<string>('MESH_OPERATOR_NAME') || null,
        contact_email:
          this.configService.get<string>('MESH_CONTACT_EMAIL') || null,
      },
      // AGPL-3.0 §13: users of a hosted copy must be offered its source.
      source_code_url:
        this.configService.get<string>('SOURCE_CODE_URL') || null,
    };
  }

  private async viewerCollege(
    userId: string | undefined,
  ): Promise<CollegeProfile | null> {
    if (userId) {
      const user = await this.users.findOne({
        where: { id: userId },
        select: ['id', 'college_id'],
      });
      if (user?.college_id) return this.colleges.profile(user.college_id);
    }
    const boot = this.colleges.bootCollegeId;
    return boot ? this.colleges.profile(boot) : null;
  }
}
