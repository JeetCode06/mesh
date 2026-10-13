import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OperatorGuard } from './operator.guard';
import { OperatorsService } from './operators.service';
import { ClubsService } from '../clubs/clubs.service';
import { ReportsService } from './reports.service';
import { SetClubVerifiedDto } from '../clubs/dto/club-settings.dto';

@ApiTags('operators')
@ApiBearerAuth()
@Controller('operators')
@UseGuards(JwtAuthGuard)
export class OperatorsController {
  constructor(
    private readonly operators: OperatorsService,
    private readonly clubs: ClubsService,
    private readonly reports: ReportsService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Whether the signed-in user is an operator' })
  me(@Req() req: Request) {
    return { is_operator: this.operators.isOperator(req.user!.email) };
  }

  @Post('clubs/:clubId/verify')
  @UseGuards(OperatorGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a club as verified, or remove the mark' })
  verifyClub(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: SetClubVerifiedDto,
  ) {
    return this.clubs.setVerified(clubId, dto.verified);
  }

  @Get('reports')
  @UseGuards(OperatorGuard)
  @ApiOperation({ summary: 'Open event reports' })
  listReports() {
    return this.reports.listOpen();
  }

  @Post('reports/:reportId/resolve')
  @UseGuards(OperatorGuard)
  @HttpCode(HttpStatus.OK)
  resolveReport(
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Req() req: Request,
  ) {
    return this.reports.resolve(reportId, req.user!.id);
  }

  @Post('users/:userId/revoke-sessions')
  @UseGuards(OperatorGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign a user out of all sessions' })
  revokeSessions(
    @Req() req: Request,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.operators.revokeSessions(userId, req.user!.id, req.ip);
  }
}
