import {
  Controller,
  Post,
  Patch,
  Delete,
  Body,
  Get,
  Param,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  IsUUID,
  IsString,
  MaxLength,
  IsEmail,
  IsNotEmpty,
} from 'class-validator';
import { TeamsService } from './teams.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

export class CreateTeamDto {
  @IsUUID()
  eventId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class InviteTeamMemberDto {
  @IsEmail()
  email!: string;
}

@ApiTags('Teams')
@ApiBearerAuth()
@Controller('teams')
@UseGuards(JwtAuthGuard)
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  // rate limit team creation to prevent spam
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(@Req() req: Request, @Body() dto: CreateTeamDto) {
    return this.teamsService.create(req.user!.id, dto.eventId, dto.name);
  }

  // rate limit team invitations to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/invite')
  invite(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) teamId: string,
    @Body() dto: InviteTeamMemberDto,
  ) {
    return this.teamsService.inviteMember(req.user!.id, teamId, dto.email);
  }

  @Get('my-teams')
  getMyTeams(@Req() req: Request) {
    return this.teamsService.getMyTeams(req.user!.id);
  }

  @Get('event/:eventId/mine')
  getMyTeamForEvent(
    @Req() req: Request,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ) {
    return this.teamsService.getMyTeamForEvent(req.user!.id, eventId);
  }

  /** Leave a team, or (as captain) remove someone. */
  @Delete('members/:memberId')
  removeMember(
    @Req() req: Request,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.teamsService.removeMember(memberId, req.user!.id);
  }

  @Get('invites/pending')
  getMyPendingInvites(@Req() req: Request) {
    return this.teamsService.getMyPendingInvites(req.user!.id);
  }

  // rate limit team invite acceptance to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('members/:memberId/accept')
  acceptInvite(
    @Req() req: Request,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.teamsService.acceptInvite(memberId, req.user!.id);
  }

  // rate limit team invite rejection to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch('members/:memberId/reject')
  rejectInvite(
    @Req() req: Request,
    @Param('memberId', ParseUUIDPipe) memberId: string,
  ) {
    return this.teamsService.rejectInvite(memberId, req.user!.id);
  }
}
