import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import {
  DrawDto,
  MatchScoreDto,
  SetupTournamentDto,
  UpdateMatchDto,
} from './dto/tournament.dto';
import { TournamentsService } from './tournaments.service';

@ApiTags('Tournaments')
@Controller()
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Get('events/:id/tournament')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Fixtures, live scores, standings and winners. Open to anyone',
  })
  view(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.tournaments.view(id, req.user?.id);
  }

  @Put('events/:id/tournament')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Run the event as a knockout or a league' })
  setup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetupTournamentDto,
    @Req() req: Request,
  ) {
    return this.tournaments.setup(id, req.user!.id, dto);
  }

  @Post('events/:id/tournament/draw')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Make the fixtures from everyone registered' })
  draw(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DrawDto,
    @Req() req: Request,
  ) {
    return this.tournaments.draw(id, req.user!.id, dto);
  }

  @Post('events/:id/tournament/finish')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Declare the winners; they get achievements' })
  finish(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.tournaments.finish(id, req.user!.id);
  }

  @Patch('matches/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Set when and where a match is played' })
  updateMatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMatchDto,
    @Req() req: Request,
  ) {
    return this.tournaments.updateMatch(id, req.user!.id, dto);
  }

  @Put('matches/:id/score')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Keep score: organisers and volunteers, live or final',
  })
  score(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MatchScoreDto,
    @Req() req: Request,
  ) {
    return this.tournaments.score(id, req.user!.id, dto);
  }
}
