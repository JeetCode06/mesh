import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ActivityPointsService } from './activity-points.service';
import { ClaimPointsDto } from './dto/activity-points.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Activity Points')
@ApiBearerAuth()
@Controller('activity-points')
@UseGuards(JwtAuthGuard)
export class ActivityPointsController {
  constructor(private readonly service: ActivityPointsService) {}

  @Get('rules')
  @ApiOperation({ summary: 'What students can earn points for' })
  listRules(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listRules(
      req.user!.id,
      Number(page) || 1,
      Number(limit) || 100,
    );
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('claims')
  @ApiOperation({ summary: 'Declare an activity, with proof' })
  submitClaim(@Req() req: Request, @Body() dto: ClaimPointsDto) {
    return this.service.submitClaim(req.user!.id, dto);
  }

  @Get('claims/mine')
  getMyClaims(@Req() req: Request) {
    return this.service.getMyClaims(req.user!.id);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Confirmed and estimated totals with breakdown' })
  getMyPoints(@Req() req: Request) {
    return this.service.getMyPoints(req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('report')
  @ApiOperation({
    summary: 'Download the record to take to your faculty advisor (.docx)',
  })
  async downloadReport(@Req() req: Request, @Res() res: Response) {
    const { buffer, filename } = await this.service.generateReport(
      req.user!.id,
    );
    res.set({
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}
