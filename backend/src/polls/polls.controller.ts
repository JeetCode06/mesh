import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  ParseUUIDPipe,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PollsService } from './polls.service';
import { CreatePollDto } from './dto/create-poll.dto';
import { CastVoteDto } from './dto/cast-vote.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { Request as ExpressRequest } from 'express';

@ApiTags('polls')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PollsController {
  constructor(private readonly pollsService: PollsService) {}

  // rate limit poll creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('polls')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a poll for an event (organisers)' })
  create(@Body() dto: CreatePollDto, @Request() req: ExpressRequest) {
    return this.pollsService.create(dto, req.user!.id);
  }

  // rate limit poll activation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('polls/:id/activate')
  @ApiOperation({
    summary:
      'Make a poll live — deactivates other active polls for the event (organisers)',
  })
  activate(
    @Param('id', ParseUUIDPipe) pollId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.activate(pollId, req.user!.id);
  }

  // rate limit poll deactivation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('polls/:id/deactivate')
  @ApiOperation({
    summary: 'Close a poll and broadcast final results (organisers)',
  })
  deactivate(
    @Param('id', ParseUUIDPipe) pollId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.deactivate(pollId, req.user!.id);
  }

  // rate limit poll voting to prevent vote manipulation
  @Throttle({ default: { limit: 100, ttl: 60_000 } })
  @Post('polls/:id/vote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cast a vote (must have CONFIRMED/ATTENDED registration)',
  })
  vote(
    @Param('id', ParseUUIDPipe) pollId: string,
    @Body() dto: CastVoteDto,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.vote(pollId, dto, req.user!.id);
  }

  @Get('polls/:id/results')
  @ApiOperation({ summary: 'Get live poll results' })
  getResults(@Param('id', ParseUUIDPipe) pollId: string) {
    return this.pollsService.getResults(pollId);
  }

  @Get('events/:id/polls/active')
  @ApiOperation({ summary: 'The running poll, for people at the event' })
  getActive(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.getActiveForAttendee(eventId, req.user!.id);
  }

  @Delete('polls/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a poll (organisers)' })
  remove(
    @Param('id', ParseUUIDPipe) pollId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.remove(pollId, req.user!.id);
  }

  @Get('events/:id/polls')
  @ApiOperation({ summary: 'List all polls for an event (organisers)' })
  getPollsForEvent(
    @Param('id', ParseUUIDPipe) eventId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.pollsService.getPollsForEvent(eventId, req.user!.id);
  }
}
