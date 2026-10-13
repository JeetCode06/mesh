import { FeatureFlagGuard } from '../common/guards/feature-flag.guard';
import { RequiresFeature } from '../common/decorators/requires-feature.decorator';
import { PlanFeature } from '../common/enums/plan-feature.enum';
import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  Query,
  ParseUUIDPipe,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { VolunteersService } from './volunteers.service';
import { CreateStationDto } from './dto/create-station.dto';
import { AssignVolunteerDto } from './dto/assign-volunteer.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { Request as ExpressRequest } from 'express';

@ApiTags('volunteers')
@Controller()
@UseGuards(JwtAuthGuard, FeatureFlagGuard)
@RequiresFeature(PlanFeature.VOLUNTEER_SCHEDULING)
@ApiBearerAuth()
export class VolunteersController {
  constructor(private readonly volunteersService: VolunteersService) {}

  // rate limit station creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('events/:id/stations')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a volunteer station for an event (Club Lead / Admin)',
  })
  createStation(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateStationDto,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.createStation(
      eventId,
      dto,
      req.user!.id,
      req.user!.role,
    );
  }

  @Get('events/:id/stations')
  @ApiOperation({
    summary:
      'List all stations with assignments for an event (Club Lead / Admin)',
  })
  getStations(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Request() req: ExpressRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // cap stations list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.volunteersService.getStations(
      eventId,
      req.user!.id,
      req.user!.role,
      Number(page) || 1,
      safeLimit,
    );
  }

  // rate limit volunteer assignment to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('stations/:id/assign')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Assign a volunteer to a station (Club Lead / Admin)',
  })
  assignVolunteer(
    @Param('id', ParseUUIDPipe) stationId: string,
    @Body() dto: AssignVolunteerDto,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.assignVolunteer(
      stationId,
      dto,
      req.user!.id,
      req.user!.role,
    );
  }

  // rate limit assignment confirmation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('assignments/:id/confirm')
  @ApiOperation({ summary: 'Volunteer confirms their own assignment' })
  confirmAssignment(
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.confirmAssignment(assignmentId, req.user!.id);
  }

  @Get('events/:id/my-assignment')
  @ApiOperation({
    summary: "Get the calling volunteer's assignment(s) for an event",
  })
  getMyAssignment(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.getMyAssignment(eventId, req.user!.id);
  }
}
