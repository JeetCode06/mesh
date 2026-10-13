import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  UseGuards,
  Req,
  Query,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import type { Request as ExpressRequest } from 'express';
import { NotificationService } from './notification.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get('history')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get notification history',
    description: 'Retrieve recent notifications for the current user',
  })
  async getHistory(
    @Req() req: ExpressRequest,
    @Query('limit', new ParseIntPipe({ errorHttpStatusCode: 400 }))
    limit?: number,
  ) {
    // cap notification history limit to prevent timeout attacks
    const safeLimit = Math.min(Math.max(1, limit || 50), 500);

    const notifications = await this.notificationService.getNotificationHistory(
      req.user!.id,
      safeLimit,
    );
    return {
      data: notifications,
      meta: { total: notifications.length },
    };
  }

  @Get('preferences')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get notification preferences',
    description: 'Retrieve user notification preferences (future feature)',
  })
  async getPreferences(@Req() req: ExpressRequest) {
    // Future implementation: fetch user notification preferences
    // For now, return default preferences
    return {
      email: { enabled: true, categories: ['auth', 'registration', 'events'] },
      push: {
        enabled: true,
        categories: ['registration', 'events', 'reminders'],
      },
      sms: { enabled: false, categories: [] },
      unsubscribeToken: null,
    };
  }

  // rate limit preference updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('preferences')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Update notification preferences',
    description: 'Update user notification preferences (future feature)',
  })
  async updatePreferences(
    @Req() req: ExpressRequest,
    @Body() preferences: Record<string, unknown>,
  ) {
    // Future implementation: update user notification preferences
    return { message: 'Preferences updated successfully', preferences };
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get notifications',
    description: 'Retrieve notifications for the current user',
  })
  async getNotifications(@Req() req: ExpressRequest) {
    return this.notificationService.getNotifications(req.user!.id);
  }

  @Post(':id/read')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Mark notification as read',
    description: 'Mark a notification as read',
  })
  async markAsRead(@Param('id') id: string, @Req() req: ExpressRequest) {
    return this.notificationService.markAsRead(id, req.user!.id);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Delete notification',
    description: 'Delete a notification',
  })
  async deleteNotification(
    @Param('id') id: string,
    @Req() req: ExpressRequest,
  ) {
    return this.notificationService.deleteNotification(id, req.user!.id);
  }
}
