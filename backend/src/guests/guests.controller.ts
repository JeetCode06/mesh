import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { GuestsService } from './guests.service';
import { RegisterGuestDto } from './dto/register-guest.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { Request as ExpressRequest } from 'express';

@ApiTags('guests')
@Controller()
export class GuestsController {
  constructor(private readonly guestsService: GuestsService) {}

  /**
   * Public endpoint — no JWT required.
   * Rate-limited to 5 requests per IP per hour (overrides global 20/min).
   * External students from other colleges register themselves here.
   * Now requires email verification before QR code is accessible.
   */
  @Post('events/:id/guest-register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @ApiOperation({
    summary: 'Register as an external/guest attendee (no account required)',
  })
  register(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body() dto: RegisterGuestDto,
  ): Promise<{ message: string }> {
    return this.guestsService.register(eventId, dto);
  }

  /**
   * Verify email ownership for guest registrations.
   * Public endpoint — no JWT required.
   * Verification token sent via email.
   */
  @Post('guests/verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify email ownership and retrieve QR ticket' })
  async verifyEmail(
    @Query('token') token?: string,
  ): Promise<{ message: string; guest_id: string }> {
    if (!token) {
      throw new BadRequestException('Verification token is required');
    }
    const result = await this.guestsService.verifyEmailByToken(token);
    return {
      message: 'Email verified. Your QR ticket has been sent to your email.',
      guest_id: result.id,
    };
  }

  /**
   * JWT-protected.
   * Club Lead membership check is enforced in GuestsService.findByEvent()
   * — same pattern as EventsService.getAttendees(). UserRole has no CLUB_LEAD
   * value; lead status is a MembershipRole on club_memberships, not on users.
   * add pagination to prevent loading all guests at once
   */
  @Get('events/:id/guests')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List all guest registrations for an event (Club Lead / Admin)',
  })
  findByEvent(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Request() req: ExpressRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // Cap limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.guestsService.findByEvent(
      eventId,
      req.user!.id,
      req.user!.role,
      Number(page) || 1,
      safeLimit,
    );
  }
}
