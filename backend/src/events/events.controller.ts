import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import type { Request as ExpressRequest } from 'express';
import { EventsService } from './events.service';
import { ReportsService } from '../operators/reports.service';
import { IsString, MaxLength, MinLength } from 'class-validator';

class ReportEventDto {
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
import { ClubsService } from '../clubs/clubs.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { CalendarQueryDto } from './dto/calendar.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly clubsService: ClubsService,
    private readonly reportsService: ReportsService,
  ) {}

  // ── Public event listing (with optional timeframe filter) ──
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(@Query() query: QueryEventsDto) {
    return this.eventsService.findAll(query);
  }

  // ⚠️ All named GET routes MUST appear before @Get(':id')

  @Get('calendar')
  @UseGuards(OptionalJwtAuthGuard)
  calendar(@Query() q: CalendarQueryDto, @Request() req: ExpressRequest) {
    return this.eventsService.calendar(
      new Date(q.from),
      new Date(q.to),
      req.user?.id,
    );
  }

  @Post(':id/report')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  report(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportEventDto,
    @Request() req: ExpressRequest,
  ) {
    return this.reportsService.report(id, req.user!.id, dto.reason);
  }

  @Get('managed')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  findManaged(@Request() req: ExpressRequest) {
    return this.eventsService.findManaged(req.user!.id);
  }

  @Get('following')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getFollowingEvents(
    @Request() req: ExpressRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const userId = req.user!.id;
    const collegeId = req.user!.collegeId as string;

    // cap following events limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    const follows = await this.clubsService.getFollowedClubs(userId);
    const clubIds = follows.map((f) => f.club_id);

    if (clubIds.length === 0) {
      return { data: [], total: 0, page: 1, totalPages: 0 };
    }

    return this.eventsService.findByClubIds(
      clubIds,
      collegeId,
      Number(page) || 1,
      safeLimit,
    );
  }

  @Get('saved')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getSavedEvents(
    @Request() req: ExpressRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // cap saved events limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    return this.eventsService.getSavedEvents(
      req.user!.id,
      req.user!.collegeId as string,
      Number(page) || 1,
      safeLimit,
    );
  }

  // validate slug parameter to prevent unbounded queries
  @Get('slug/:slug')
  @UseGuards(OptionalJwtAuthGuard)
  findBySlug(@Param('slug') slug: string, @Request() req: ExpressRequest) {
    if (!slug || slug.length > 200) {
      throw new BadRequestException(
        'Slug must be between 1 and 200 characters',
      );
    }
    if (!/^[a-z0-9_-]+$/.test(slug)) {
      throw new BadRequestException(
        'Slug can only contain lowercase letters, numbers, underscores, and hyphens',
      );
    }
    return this.eventsService.findForViewer(
      { deep_link_slug: slug },
      req.user?.id,
    );
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.findForViewer({ id }, req.user?.id);
  }

  @Get(':id/attendees')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getAttendees(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.getAttendees(id, req.user!.id);
  }

  @Get(':id/is-saved')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async isEventSaved(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    const saved = await this.eventsService.isEventSaved(id, req.user!.id);
    return { saved };
  }

  // rate limit event creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateEventDto, @Request() req: ExpressRequest) {
    return this.eventsService.create(dto, req.user!.id);
  }

  // rate limit event saving to prevent spam
  @Throttle({ default: { limit: 50, ttl: 60_000 } })
  @Post(':id/save')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  saveEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.saveEvent(id, req.user!.id);
  }

  // rate limit event updates to prevent rapid modification attacks
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Put(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.update(id, dto, req.user!.id);
  }

  // rate limit unsave operations to prevent spam
  @Throttle({ default: { limit: 50, ttl: 60_000 } })
  @Delete(':id/save')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  unsaveEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.unsaveEvent(id, req.user!.id);
  }

  // rate limit event deletion to prevent accidental removal spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.remove(id, req.user!.id);
  }
}
