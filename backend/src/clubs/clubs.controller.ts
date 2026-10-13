import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ClubsService } from './clubs.service';
import { CreateClubDto } from './dto/create-club.dto';
import { AssignRoleDto } from './dto/assign-role.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { UserRole } from '../users/entities/user.entity';

@ApiTags('Clubs')
@Controller('clubs')
export class ClubsController {
  constructor(private readonly clubsService: ClubsService) {}

  // scope by college
  // paginated
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Req() req: Request,
    @Query('college_id') collegeIdParam?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const user = req.user;
    // non-SUPERADMIN users can only view their own college's clubs
    const collegeId =
      user?.role === UserRole.SUPERADMIN && collegeIdParam
        ? collegeIdParam
        : (user?.collegeId ?? undefined);

    // cap clubs list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    return this.clubsService.findAll(collegeId, Number(page) || 1, safeLimit);
  }

  // ⚠️ MUST appear before @Get(':clubId')
  @Get('following')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getFollowedClubs(@Req() req: Request) {
    const follows = await this.clubsService.getFollowedClubs(req.user!.id);
    return follows.map((f) => ({
      id: f.club_id,
      followedAt: f.created_at,
      club: f.club,
    }));
  }

  @Get('my-memberships')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getMyMemberships(@Req() req: Request) {
    return this.clubsService.getMyMemberships(req.user!.id);
  }

  // use :clubId instead of :id to prevent collision with event/:id routes
  @Get(':clubId')
  @UseGuards(OptionalJwtAuthGuard)
  async findOne(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    // scope by college to prevent cross-college data leakage
    const club = await this.clubsService.findOne(clubId);
    const user = req.user;
    if (
      club &&
      user?.collegeId &&
      club.college_id !== user.collegeId &&
      user.role !== UserRole.SUPERADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    return club;
  }

  @Get(':clubId/members')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async getMembers(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // scope by college for member roster access
    const club = await this.clubsService.findOne(clubId);
    const user = req.user;
    if (
      club &&
      user?.collegeId &&
      club.college_id !== user.collegeId &&
      user.role !== UserRole.SUPERADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }

    // Require user to be club member or leader to view members list (no public roster)
    if (
      user &&
      user.role !== UserRole.ADMIN &&
      user.role !== UserRole.SUPERADMIN
    ) {
      const membership = await this.clubsService.getMembershipForUser(
        clubId,
        user.id,
      );
      if (!membership) {
        throw new ForbiddenException(
          'Only club members can view the member roster',
        );
      }
    }

    // cap club members list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.clubsService.getMembers(clubId, Number(page) || 1, safeLimit);
  }

  @Get(':clubId/followers/count')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getFollowerCount(@Param('clubId', ParseUUIDPipe) clubId: string) {
    const count = await this.clubsService.getFollowerCount(clubId);
    return { count };
  }

  @Get(':clubId/is-following')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async isFollowing(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    const following = await this.clubsService.isFollowing(clubId, req.user!.id);
    return { following };
  }

  // pass collegeId from JWT so service doesn't trust DTO body
  // rate limit club creation to prevent spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateClubDto, @Req() req: Request) {
    return this.clubsService.create(
      dto,
      req.user!.id,
      req.user!.collegeId as string,
    );
  }

  @Get(':clubId/member-confirmations')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getMemberConfirmations(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Query('semester') semester: string,
    @Req() req: Request,
  ) {
    if (!semester || !/^\d{4}-(odd|even)$/.test(semester)) {
      throw new BadRequestException(
        'Invalid semester format. Use YYYY-odd or YYYY-even',
      );
    }
    return this.clubsService.getMemberConfirmations(
      clubId,
      req.user!.id,
      semester,
    );
  }

  @Patch(':clubId/member-confirmations/:disputeId/verify')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  verifyMember(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.setLeadVerified(
      clubId,
      disputeId,
      req.user!.id,
      true,
    );
  }

  @Patch(':clubId/member-confirmations/:disputeId/reject')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  rejectMember(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('disputeId', ParseUUIDPipe) disputeId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.setLeadVerified(
      clubId,
      disputeId,
      req.user!.id,
      false,
    );
  }

  @Get(':clubId/my-membership')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async getMyMembership(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    const m = await this.clubsService.getMembershipForUser(
      clubId,
      req.user!.id,
    );
    return m ? { role: m.role } : null;
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':clubId/join')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  joinClub(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.joinClub(
      clubId,
      req.user!.id,
      req.user!.collegeId as string,
    );
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Delete(':clubId/leave')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  leaveClub(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.leaveClub(clubId, req.user!.id);
  }

  // rate limit follow operations to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':clubId/follow')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  followClub(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.followClub(clubId, req.user!.id);
  }

  // rate limit club updates to prevent abuse
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':clubId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  update(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: Partial<CreateClubDto>,
    @Req() req: Request,
  ) {
    return this.clubsService.update(clubId, dto, req.user!.id, req.user!.role);
  }

  // rate limit role assignments to prevent member takeover attacks
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':clubId/members/:userId/role')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Assign a role to a club member',
    description:
      'Leads can assign member or volunteer. Only admins can assign lead or admin roles. ' +
      'Leads cannot demote themselves.',
  })
  assignRole(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignRoleDto,
    @Req() req: Request,
  ) {
    // Pass collegeId for college-scoped role changes
    return this.clubsService.assignRole(
      clubId,
      userId,
      dto.role,
      req.user!.id,
      req.user!.role,
      req.user!.collegeId as string | undefined,
    );
  }

  // rate limit unfollow operations to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Delete(':clubId/follow')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  unfollowClub(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.clubsService.unfollowClub(clubId, req.user!.id);
  }

  // rate limit club deletion to prevent accidental removal spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Delete(':clubId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  remove(@Param('clubId', ParseUUIDPipe) clubId: string, @Req() req: Request) {
    return this.clubsService.remove(clubId, req.user!.id, req.user!.role);
  }

  // ── Semester membership confirmations ─────────────────────────────────────
  // Called on login to get the list of clubs requiring "still a member?" prompt.

  @Get('my/pending-confirmations')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'List clubs needing semester membership confirmation',
    description:
      'Returns clubs where the user is an active member but has not yet submitted ' +
      'a membership claim for the given semester. Use semester format "YYYY-odd" or "YYYY-even".',
  })
  getPendingMembershipConfirmations(
    @Req() req: Request,
    @Query('semester') semester: string,
  ) {
    if (!semester || !/^\d{4}-(odd|even)$/.test(semester)) {
      return { data: [] };
    }
    return this.clubsService.getPendingMembershipConfirmations(
      req.user!.id,
      semester,
    );
  }

  @Post(':clubId/confirm-semester')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Confirm semester club membership',
    description:
      'Creates a PENDING point dispute for club_member or club_office_bearer ' +
      'tagged with the given semester. FA bulk-approves these at year end.',
  })
  confirmSemesterMembership(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Query('semester') semester: string,
    @Req() req: Request,
  ) {
    if (!semester || !/^\d{4}-(odd|even)$/.test(semester)) {
      throw new Error('semester must be in format YYYY-odd or YYYY-even');
    }
    return this.clubsService.confirmSemesterMembership(
      req.user!.id,
      clubId,
      semester,
    );
  }
}
