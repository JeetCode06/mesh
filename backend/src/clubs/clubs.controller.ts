import { MembershipRole } from './entities/club-membership.entity';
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
import { UpdateClubDto } from './dto/update-club.dto';
import { SetPositionDto, UpdateClubSettingsDto } from './dto/club-settings.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';

@ApiTags('Clubs')
@Controller('clubs')
export class ClubsController {
  constructor(private readonly clubsService: ClubsService) {}

  // scope by college
  // paginated
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('college') college?: string,
    @Query('q') q?: string,
  ) {
    // cap clubs list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);
    const slug =
      college && /^[a-z0-9-]{1,40}$/.test(college) ? college : undefined;

    const search = q?.trim().slice(0, 80) || undefined;
    return this.clubsService.findAll(
      Number(page) || 1,
      safeLimit,
      slug,
      search,
    );
  }

  // MUST appear before @Get(':clubId')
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
  async findOne(@Param('clubId', ParseUUIDPipe) clubId: string) {
    const club = await this.clubsService.findOne(clubId);
    // Only the public part of the college.
    if (club.college) {
      const { id, slug, short_name, name, is_verified } = club.college;
      club.college = {
        id,
        slug,
        short_name,
        name,
        is_verified,
      } as typeof club.college;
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
    // Rosters are visible to members only.
    const user = req.user;
    if (user) {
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
    return this.clubsService.create(dto, req.user!.id);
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
    return m
      ? {
          role: m.role,
          position: m.position,
          can_manage_funds:
            m.role === MembershipRole.LEAD || m.can_manage_funds,
        }
      : null;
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
    @Body() dto: UpdateClubDto,
    @Req() req: Request,
  ) {
    return this.clubsService.update(clubId, dto, req.user!.id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':clubId/settings')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Change club settings: modules, branding, links, UPI address',
  })
  updateSettings(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: UpdateClubSettingsDto,
    @Req() req: Request,
  ) {
    return this.clubsService.updateSettings(clubId, dto, req.user!.id);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch(':clubId/members/:userId/position')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Set the title shown next to a member' })
  setPosition(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SetPositionDto,
    @Req() req: Request,
  ) {
    return this.clubsService.setPosition(
      clubId,
      userId,
      dto.position,
      req.user!.id,
    );
  }

  // rate limit role assignments to prevent member takeover attacks
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch(':clubId/members/:userId/role')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Assign a role to a club member',
    description:
      'Only leads can assign roles. A lead can make someone a co-lead and can ' +
      'step down, but cannot demote another lead; a club always keeps one lead.',
  })
  assignRole(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignRoleDto,
    @Req() req: Request,
  ) {
    return this.clubsService.assignRole(clubId, userId, dto.role, req.user!.id);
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
    return this.clubsService.remove(clubId, req.user!.id);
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
      'tagged with the given semester. A club lead confirms or rejects it.',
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
