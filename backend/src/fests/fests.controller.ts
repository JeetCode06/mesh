import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import {
  CreateFestDto,
  InviteFestClubDto,
  UpdateFestDto,
} from './dto/fest.dto';
import { FestsService } from './fests.service';

@ApiTags('Fests')
@Controller('fests')
export class FestsController {
  constructor(private readonly fests: FestsService) {}

  @Get()
  @ApiOperation({
    summary: 'Published fests, upcoming first (past=true for past ones)',
  })
  list(@Query('college') college?: string, @Query('past') past?: string) {
    const slug =
      college && /^[a-z0-9-]{1,40}$/.test(college) ? college : undefined;
    return this.fests.list({ college: slug, past: past === 'true' });
  }

  @Get('for-club/:clubId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fests a club can add its events to' })
  forClub(@Param('clubId', ParseUUIDPipe) clubId: string, @Req() req: Request) {
    return this.fests.forClub(clubId, req.user!.id);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'A fest with its clubs and events' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.fests.findOne(id, req.user?.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start a fest (club leads and core)' })
  create(@Body() dto: CreateFestDto, @Req() req: Request) {
    return this.fests.create(dto, req.user!.id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFestDto,
    @Req() req: Request,
  ) {
    return this.fests.update(id, dto, req.user!.id);
  }

  @Post(':id/clubs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invite a club from any college to be a partner' })
  invite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InviteFestClubDto,
    @Req() req: Request,
  ) {
    return this.fests.invite(id, dto.club_id, req.user!.id);
  }

  @Post(':id/clubs/:clubId/accept')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.fests.accept(id, clubId, req.user!.id);
  }

  @Delete(':id/clubs/:clubId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a partner, or decline or leave' })
  removePartner(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.fests.removePartner(id, clubId, req.user!.id);
  }
}
