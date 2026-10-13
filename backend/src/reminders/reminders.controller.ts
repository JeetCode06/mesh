import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RemindersService } from './reminders.service';

/**
 * Reminders are scheduled automatically when a registration is confirmed.
 * Users can list theirs and opt out of individual ones.
 */
@Controller('reminders')
@UseGuards(JwtAuthGuard)
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get()
  async getReminders(@Req() req: ExpressRequest) {
    return this.remindersService.getReminders(req.user!.id);
  }

  @Delete(':id')
  async deleteReminder(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: ExpressRequest,
  ) {
    return this.remindersService.deleteReminder(id, req.user!.id);
  }
}
