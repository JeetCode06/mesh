import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Req,
} from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { RemindersService } from './reminders.service';

@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get()
  async getReminders(@Req() req: ExpressRequest) {
    return this.remindersService.getReminders(req.user!.id);
  }

  @Post()
  async createReminder(@Body() createDto: any, @Req() req: ExpressRequest) {
    return this.remindersService.createReminder(req.user!.id, createDto);
  }

  @Delete(':id')
  async deleteReminder(@Param('id') id: string, @Req() req: ExpressRequest) {
    return this.remindersService.deleteReminder(id, req.user!.id);
  }
}
