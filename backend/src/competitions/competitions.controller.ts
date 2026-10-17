import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  AddJudgeDto,
  PublishResultsDto,
  ScoreDto,
  SetupCompetitionDto,
  SubmitEntryDto,
} from './dto/competition.dto';
import { CompetitionsService } from './competitions.service';

@ApiTags('Competitions')
@Controller()
export class CompetitionsController {
  constructor(private readonly competitions: CompetitionsService) {}

  // Organisers

  @Put('events/:id/competition')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Run the event as a competition: rubric and deadline',
  })
  setup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetupCompetitionDto,
    @Req() req: Request,
  ) {
    return this.competitions.setup(id, req.user!.id, dto);
  }

  @Get('events/:id/competition/manage')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Entries ranked by score, and the judges' })
  manage(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.competitions.organiserView(id, req.user!.id);
  }

  @Post('events/:id/judges')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Invite a judge, who scores through an emailed link',
  })
  addJudge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddJudgeDto,
    @Req() req: Request,
  ) {
    return this.competitions.addJudge(id, req.user!.id, dto);
  }

  @Delete('events/:id/judges/:judgeId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a judge and their scores' })
  removeJudge(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('judgeId', ParseUUIDPipe) judgeId: string,
    @Req() req: Request,
  ) {
    return this.competitions.removeJudge(id, judgeId, req.user!.id);
  }

  @Post('events/:id/results')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Publish the winners as achievements' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishResultsDto,
    @Req() req: Request,
  ) {
    return this.competitions.publishResults(id, req.user!.id, dto);
  }

  // Participants

  @Get('events/:id/competition')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "The competition and your (team's) entry" })
  mine(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.competitions.participantView(id, req.user!.id);
  }

  @Put('events/:id/submission')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Make or change your (team's) entry" })
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitEntryDto,
    @Req() req: Request,
  ) {
    return this.competitions.submit(id, req.user!.id, dto);
  }

  // Anyone

  @Get('events/:id/results')
  @ApiOperation({ summary: 'Published winners' })
  results(@Param('id', ParseUUIDPipe) id: string) {
    return this.competitions.results(id);
  }

  // Judges, through their private link

  @Get('judging/:token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: "A judge's view: the rubric and the entries" })
  judgeView(@Param('token') token: string) {
    return this.competitions.judgeView(token);
  }

  @Put('judging/:token/scores/:submissionId')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'A judge marks an entry' })
  score(
    @Param('token') token: string,
    @Param('submissionId', ParseUUIDPipe) submissionId: string,
    @Body() dto: ScoreDto,
  ) {
    return this.competitions.score(token, submissionId, dto);
  }
}
