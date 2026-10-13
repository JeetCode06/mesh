import {
  BadRequestException,
  Controller,
  Get,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { VenuesService } from './venues.service';

@ApiTags('Venues')
@ApiBearerAuth()
@Controller('venues')
@UseGuards(JwtAuthGuard)
export class VenuesController {
  constructor(private readonly venues: VenuesService) {}

  @Get()
  @ApiOperation({ summary: 'Buildings and rooms from the college config' })
  list() {
    return this.venues.list();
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
