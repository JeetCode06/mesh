import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CohostsService } from './cohosts.service';

class CohostClubDto {
  @IsUUID()
  club_id!: string;
}

@ApiTags('Events')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class CohostsController {
  constructor(private readonly cohosts: CohostsService) {}

  @Get('events/:id/cohosts')
  list(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.cohosts.list(id, req.user!.id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('events/:id/cohosts')
  invite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CohostClubDto,
    @Req() req: Request,
  ) {
    return this.cohosts.invite(id, dto.club_id, req.user!.id);
  }

  @Post('events/:id/cohosts/:clubId/accept')
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.cohosts.accept(id, clubId, req.user!.id);
  }

  @Delete('events/:id/cohosts/:clubId')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.cohosts.remove(id, clubId, req.user!.id);
  }

  @Get('me/cohost-invites')
  pending(@Req() req: Request) {
    return this.cohosts.pendingForUser(req.user!.id);
  }
}
