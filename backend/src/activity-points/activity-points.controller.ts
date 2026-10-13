import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  ForbiddenException,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ActivityPointsService } from './activity-points.service';
import { CreatePointRuleDto, ClaimPointsDto } from './dto/activity-points.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Activity Points')
@ApiBearerAuth()
@Controller('activity-points')
@UseGuards(JwtAuthGuard)
export class ActivityPointsController {
  constructor(private readonly service: ActivityPointsService) {}

  // rate limit rule seeding to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('rules/seed')
  seedRules(@Req() req: Request) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.service.seedDefaultRules();
  }

  // rate limit rule creation to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('rules')
  createRule(@Req() req: Request, @Body() dto: CreatePointRuleDto) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.service.createRule(dto);
  }

  // paginated
  @Get('rules')
  listRules(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.service.listRules(Number(page) || 1, Number(limit) || 100);
  }

  // rate limit rule updates to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch('rules/:id')
  updateRule(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: Partial<CreatePointRuleDto>,
  ) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.service.updateRule(id, dto);
  }

  // rate limit rule deletion to prevent spam
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Delete('rules/:id')
  deleteRule(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.service.deleteRule(id);
  }

  // rate limit activity point claims to prevent spam submissions
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('claims')
  submitClaim(@Req() req: Request, @Body() dto: ClaimPointsDto) {
    return this.service.submitClaim(req.user!.id, dto);
  }

  @Get('claims/mine')
  getMyClaims(@Req() req: Request, @Query('userId') userId?: string) {
    const isFaOrAdmin =
      req.user!.role === UserRole.FACULTY_ADVISOR ||
      isAdminOrAbove(req.user!.role);
    const targetId = isFaOrAdmin && userId ? userId : req.user!.id;
    return this.service.getMyClaims(targetId);
  }

  @Get('mine')
  getMyPoints(@Req() req: Request, @Query('userId') userId?: string) {
    const isFaOrAdmin =
      req.user!.role === UserRole.FACULTY_ADVISOR ||
      isAdminOrAbove(req.user!.role);
    const targetId = isFaOrAdmin && userId ? userId : req.user!.id;
    return this.service.getMyPoints(targetId);
  }

  // pass collegeId to scope leaderboard by college
  @Get('leaderboard')
  getLeaderboard(
    @Req() req: Request,
    @Query('department') department?: string,
    @Query('batch_year') batch_year?: string,
    @Query('limit') limit?: string,
    @Query('college_id') collegeIdParam?: string,
  ) {
    if (
      req.user!.role !== UserRole.FACULTY_ADVISOR &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException();
    }

    // cap leaderboard limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 1000);

    const collegeId =
      req.user!.role === UserRole.SUPERADMIN
        ? collegeIdParam
        : (req.user!.collegeId as string);

    return this.service.getLeaderboard(
      department,
      batch_year ? parseInt(batch_year, 10) : undefined,
      safeLimit,
      collegeId,
    );
  }
}
