import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { CollegesService } from '../colleges/colleges.service';
import { UpdateCollegeDto } from '../colleges/dto/update-college.dto';

@ApiTags('operators')
@ApiBearerAuth()
@Controller('operators')
@UseGuards(JwtAuthGuard)
export class OperatorsController {
  constructor(
    private readonly operators: OperatorsService,
    private readonly clubs: ClubsService,
    private readonly reports: ReportsService,
    private readonly colleges: CollegesService,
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

  @Get('clubs')
  @UseGuards(OperatorGuard)
  @ApiOperation({
    summary: 'Clubs not yet verified, newest first, with who started them',
  })
  listClubs() {
    return this.clubs.listForReview();
  }

  @Get('colleges')
  @UseGuards(OperatorGuard)
  @ApiOperation({ summary: 'Colleges, unverified first, with how many joined' })
  listColleges() {
    return this.colleges.listForReview();
  }

  @Post('colleges/:collegeId/verify')
  @UseGuards(OperatorGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a college as verified, or remove the mark' })
  verifyCollege(
    @Param('collegeId', ParseUUIDPipe) collegeId: string,
    @Body() dto: SetClubVerifiedDto,
  ) {
    return this.colleges.setVerified(collegeId, dto.verified);
  }

  @Patch('colleges/:collegeId')
  @UseGuards(OperatorGuard)
  @ApiOperation({ summary: "Fix a college's name or place" })
  updateCollege(
    @Param('collegeId', ParseUUIDPipe) collegeId: string,
    @Body() dto: UpdateCollegeDto,
    @Req() req: Request,
  ) {
    return this.colleges.updateDetails(collegeId, dto, {
      userId: req.user!.id,
      isOperator: true,
    });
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
