import {
  BadRequestException,
  Controller,
  Get,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { VenuesService } from './venues.service';
import { CollegesService } from '../colleges/colleges.service';

@ApiTags('Venues')
@ApiBearerAuth()
@Controller('venues')
@UseGuards(JwtAuthGuard)
export class VenuesController {
  constructor(
    private readonly venues: VenuesService,
    private readonly colleges: CollegesService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Buildings and rooms at the caller's college" })
  async list(@Req() req: Request) {
    const college = await this.colleges.forUser(req.user!.id);
    return this.venues.list(college?.id ?? null);
  }

  @Get('availability')
  @ApiOperation({ summary: 'Events holding a room at an overlapping time' })
  async availability(
    @Query('room_id', ParseUUIDPipe) roomId: string,
    @Query('start') start: string,
    @Query('end') end: string,
    @Query('ignore_event_id') ignoreEventId?: string,
  ) {
    const from = new Date(start);
    const to = new Date(end);
    if (isNaN(from.getTime()) || isNaN(to.getTime()) || to <= from) {
      throw new BadRequestException('Give a valid start and end.');
    }
    const clashes = await this.venues.clashes(roomId, from, to, ignoreEventId);
    return { available: clashes.length === 0, clashes };
  }
}
