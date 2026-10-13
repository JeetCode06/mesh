import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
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
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class VolunteersController {
  constructor(private readonly volunteersService: VolunteersService) {}

  // rate limit station creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('events/:id/stations')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a volunteer station for an event (organisers)',
  })
  createStation(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateStationDto,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.createStation(eventId, dto, req.user!.id);
  }

  @Get('events/:id/stations')
  @ApiOperation({
    summary: 'List all stations with assignments for an event (organisers)',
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
      Number(page) || 1,
      safeLimit,
    );
  }

  // rate limit volunteer assignment to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('stations/:id/assign')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Assign a volunteer to a station (organisers)',
  })
  assignVolunteer(
    @Param('id', ParseUUIDPipe) stationId: string,
    @Body() dto: AssignVolunteerDto,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.assignVolunteer(stationId, dto, req.user!.id);
  }

  @Delete('stations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a station and its assignments' })
  deleteStation(
    @Param('id', ParseUUIDPipe) stationId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.deleteStation(stationId, req.user!.id);
  }

  @Delete('assignments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Take someone off a station' })
  removeAssignment(
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.volunteersService.removeAssignment(assignmentId, req.user!.id);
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
