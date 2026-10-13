import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { FeedbackService } from './feedback.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { isAdminOrAbove } from '../common/utils/role-check.util';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Feedback')
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  // rate limit feedback submission to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateFeedbackDto, @Req() req: Request) {
    return this.feedbackService.create(dto, req.user as any);
  }

  // require auth and strip PII for non-admin users
  // paginated
  // cap feedback list limit to prevent timeout attacks
  // only event LEADs can view feedback (IDOR prevention)
  @Get('event/:eventId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getEventFeedback(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    const user = req.user!;
    const callerRole = user.role;

    // pass userId to service for LEAD verification
    const result = await this.feedbackService.findByEvent(
      eventId,
      Number(page) || 1,
      safeLimit,
      user.id,
      callerRole,
      user.collegeId as string | undefined,
    );

    // Admins/SUPERADMIN see full feedback including user info
    if (isAdminOrAbove(callerRole)) {
      return result;
    }

    // Non-admins: strip user PII (names, emails) from response
    const feedbacks = Array.isArray(result)
      ? result
      : ((result as any).feedbacks ?? []);
    const stripped = feedbacks.map((f: any) => ({
      id: f.id,
      event_id: f.event_id,
      rating: f.rating,
      comment: f.comment,
      created_at: f.created_at,
    }));
    return Array.isArray(result)
      ? stripped
      : { ...result, feedbacks: stripped };
  }
}
