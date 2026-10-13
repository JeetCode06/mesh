import {
  Controller,
  Post,
  Delete,
  Get,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WaitlistService } from './waitlist.service';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Waitlist')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlistService: WaitlistService) {}

  // rate limit waitlist join to prevent queue manipulation attacks
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  @ApiOperation({
    summary: 'Explicitly join the waitlist for a full event',
    description:
      'Only works if the event is actually at capacity. ' +
      'If seats are available, use POST /registrations instead.',
  })
  join(@Body('eventId', ParseUUIDPipe) eventId: string, @Req() req: Request) {
    return this.waitlistService.join(eventId, req.user!.id);
  }

  // rate limit waitlist leave to prevent position manipulation
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Leave the waitlist' })
  leave(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.waitlistService.leave(id, req.user!.id);
  }

  @Get('my-position/:eventId')
  @ApiOperation({
    summary: 'Check your position in the waitlist for an event',
    description:
      'Returns position (1 = next in line) and how many people are ahead of you.',
  })
  getMyPosition(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
  ) {
    return this.waitlistService.getMyPosition(eventId, req.user!.id);
  }

  // restricted to ADMIN only to prevent student PII exposure.
  // Previously any authenticated user could view the full waitlist with user details.
  // Full club-lead support (allowing event club leads to view their event waitlist)
  // requires injecting EventsService + ClubMembership repo into this controller/module —
  // that is a follow-up refactor. ADMIN access covers the immediate security gap.
  // add pagination to prevent loading entire waitlist at once
  @Get('event/:eventId')
  @ApiOperation({
    summary: 'Get the full waitlist for an event (Admin only)',
    description:
      'Returns all waitlisted users in queue order. Restricted to admins.',
  })
  getWaitlistForEvent(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (
      req.user!.role !== UserRole.ADMIN &&
      req.user!.role !== UserRole.SUPERADMIN
    ) {
      throw new ForbiddenException(
        'Only admins can view the full event waitlist',
      );
    }

    // Cap limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 1000);

    return this.waitlistService.getWaitlistForEvent(
      eventId,
      Number(page) || 1,
      safeLimit,
    );
  }
}
