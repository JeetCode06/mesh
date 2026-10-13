import { FeatureFlagGuard } from '../common/guards/feature-flag.guard';
import { RequiresFeature } from '../common/decorators/requires-feature.decorator';
import { PlanFeature } from '../common/enums/plan-feature.enum';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';

import { SeriesService } from './series.service';
import { CreateSeriesDto } from './dto/create-series.dto';

@UseGuards(FeatureFlagGuard)
@RequiresFeature(PlanFeature.EVENT_SERIES)
@Controller('series')
export class SeriesController {
  constructor(private readonly seriesService: SeriesService) {}

  // rate limit series creation to prevent spam
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  @UseGuards(AuthGuard('jwt'))
  async createSeries(@Body() dto: CreateSeriesDto, @Req() req: Request) {
    return this.seriesService.createSeries(dto, req.user!.id, req.user!.role);
  }

  // paginated
  // cap series registrations limit to prevent timeout attacks
  @Get('my-registrations')
  @UseGuards(AuthGuard('jwt'))
  async getMyRegistrations(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.seriesService.getMySeriesRegistrations(
      req.user!.id,
      Number(page) || 1,
      safeLimit,
    );
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) seriesId: string) {
    return this.seriesService.findOne(seriesId);
  }

  // rate limit series registration to prevent concurrent registration spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':id/register')
  @UseGuards(AuthGuard('jwt'))
  async register(
    @Param('id', ParseUUIDPipe) seriesId: string,
    @Req() req: Request,
  ) {
    return this.seriesService.registerForSeries(seriesId, req.user!.id);
  }

  // rate limit series registration cancellation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Delete(':id/registration')
  @UseGuards(AuthGuard('jwt'))
  async cancel(
    @Param('id', ParseUUIDPipe) seriesId: string,
    @Req() req: Request,
  ) {
    return this.seriesService.cancelSeriesRegistration(seriesId, req.user!.id);
  }

  // rate limit certificate generation to prevent batch job spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':id/certificates')
  @UseGuards(AuthGuard('jwt'))
  async triggerCertificates(
    @Param('id', ParseUUIDPipe) seriesId: string,
    @Req() req: Request,
  ) {
    return this.seriesService.triggerCertificates(
      seriesId,
      req.user!.id,
      req.user!.role,
    );
  }
}
