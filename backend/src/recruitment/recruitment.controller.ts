import { FeatureFlagGuard } from '../common/guards/feature-flag.guard';
import { RequiresFeature } from '../common/decorators/requires-feature.decorator';
import { PlanFeature } from '../common/enums/plan-feature.enum';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';

import { RecruitmentService } from './recruitment.service';
import { CreateApplicationPeriodDto } from './dto/create-application-period.dto';
import { SubmitApplicationDto } from './dto/submit-application.dto';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto';
import { UpdatePeriodStatusDto } from './dto/update-period-status.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';

@UseGuards(FeatureFlagGuard)
@RequiresFeature(PlanFeature.CLUB_RECRUITMENT)
@Controller()
export class RecruitmentController {
  constructor(private readonly recruitmentService: RecruitmentService) {}

  // rate limit recruitment period creation to prevent spam
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('clubs/:clubId/recruitment')
  @UseGuards(AuthGuard('jwt'))
  async createPeriod(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: CreateApplicationPeriodDto,
    @Req() req: Request,
  ) {
    return this.recruitmentService.createPeriod(
      clubId,
      dto,
      req.user!.id,
      req.user!.role,
    );
  }

  // add pagination to prevent loading all periods at once
  @Get('clubs/:clubId/recruitment')
  async listPeriods(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    return this.recruitmentService.listPeriodsForClub(
      clubId,
      Number(page) || 1,
      safeLimit,
    );
  }

  // paginated
  // cap applications list limit to prevent timeout attacks
  @Get('recruitment/my-applications')
  @UseGuards(AuthGuard('jwt'))
  async getMyApplications(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.recruitmentService.getMyApplications(
      req.user!.id,
      Number(page) || 1,
      safeLimit,
    );
  }

  // rate limit recruitment application submission to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('recruitment/:id/apply')
  @UseGuards(AuthGuard('jwt'))
  async apply(
    @Param('id', ParseUUIDPipe) periodId: string,
    @Body() dto: SubmitApplicationDto,
    @Req() req: Request,
  ) {
    return this.recruitmentService.apply(periodId, dto, req.user!.id);
  }

  // paginated
  // cap applications list limit to prevent timeout attacks
  @Get('recruitment/:id/applications')
  @UseGuards(AuthGuard('jwt'))
  async getApplications(
    @Param('id', ParseUUIDPipe) periodId: string,
    @Query() query: ListApplicationsQueryDto,
    @Req() req: Request,
  ) {
    const page = Number((req.query as any).page) || 1;
    const limit = Number((req.query as any).limit) || 20;
    const safeLimit = Math.min(Math.max(1, limit), 500);

    return this.recruitmentService.getApplicationsForPeriod(
      periodId,
      query,
      req.user!.id,
      req.user!.role,
      page,
      safeLimit,
    );
  }

  // rate limit period status updates to prevent rapid state changes
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('recruitment/:id/status')
  @UseGuards(AuthGuard('jwt'))
  async updatePeriodStatus(
    @Param('id', ParseUUIDPipe) periodId: string,
    @Body() dto: UpdatePeriodStatusDto,
    @Req() req: Request,
  ) {
    return this.recruitmentService.updatePeriodStatus(
      periodId,
      dto,
      req.user!.id,
      req.user!.role,
    );
  }

  // rate limit application status updates to prevent rapid status changes
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('applications/:id/status')
  @UseGuards(AuthGuard('jwt'))
  async updateApplicationStatus(
    @Param('id', ParseUUIDPipe) applicationId: string,
    @Body() dto: UpdateApplicationStatusDto,
    @Req() req: Request,
  ) {
    return this.recruitmentService.updateApplicationStatus(
      applicationId,
      dto,
      req.user!.id,
      req.user!.role,
    );
  }
}
