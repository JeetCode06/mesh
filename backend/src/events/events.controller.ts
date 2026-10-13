// src/events/events.controller.ts
// COMPLETE FILE — replaces existing events.controller.ts
// v63: passes req.user!.role to create/update/remove/getAttendees for admin bypass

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
  UseInterceptors,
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
import { ClubsService } from '../clubs/clubs.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { CollegeScopeInterceptor } from '../common/interceptors/college-scope.interceptor';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Events')
@Controller('events')
@UseInterceptors(CollegeScopeInterceptor)
export class EventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly clubsService: ClubsService,
  ) {}

  // ── Public event listing (with optional timeframe filter) ──
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Query() query: QueryEventsDto,
    @Query('college_id') collegeIdParam: string | undefined,
    @Request() req: ExpressRequest,
  ) {
    const user = req.user;
    // non-SUPERADMIN users can ONLY view their own college's events
    // never from collegeIdParam, which could leak other colleges' data
    const scopeCollegeId: string | undefined =
      user?.role === UserRole.SUPERADMIN && collegeIdParam
        ? collegeIdParam
        : (user?.collegeId ?? undefined);

    return this.eventsService.findAll(query, scopeCollegeId);
  }

  // ⚠️ All named GET routes MUST appear before @Get(':id')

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
  findBySlug(@Param('slug') slug: string) {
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
    return this.eventsService.findBySlug(slug);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.findOne(id, req.user?.id, req.user?.role);
  }

  @Get(':id/attendees')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getAttendees(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: ExpressRequest,
  ) {
    return this.eventsService.getAttendees(id, req.user!.id, req.user!.role);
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
    return this.eventsService.create(dto, req.user!.id, req.user!.role);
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
    return this.eventsService.update(id, dto, req.user!.id, req.user!.role);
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
    return this.eventsService.remove(id, req.user!.id, req.user!.role);
  }
}
