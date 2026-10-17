import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import {
  AchievementDto,
  CreditDto,
  SavePageDto,
  UpdateAchievementDto,
} from './dto/showcase.dto';
import { ShowcaseService } from './showcase.service';

@ApiTags('Showcase')
@Controller()
export class ShowcaseController {
  constructor(private readonly showcase: ShowcaseService) {}

  // Club pages

  @Get('clubs/:clubId/page')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: "A club's page: its blocks, team and achievements. Open to anyone",
  })
  page(@Param('clubId', ParseUUIDPipe) clubId: string, @Req() req: Request) {
    return this.showcase.page(clubId, req.user?.id);
  }

  @Put('clubs/:clubId/page')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: "Save the club's page (leads and core team)" })
  savePage(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: SavePageDto,
    @Req() req: Request,
  ) {
    return this.showcase.savePage(clubId, req.user!.id, dto.blocks);
  }

  // Achievements

  @Get('clubs/:clubId/achievements')
  @ApiOperation({ summary: "A club's achievements, newest first" })
  clubAchievements(@Param('clubId', ParseUUIDPipe) clubId: string) {
    return this.showcase.clubAchievements(clubId);
  }

  @Post('clubs/:clubId/achievements')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Add an achievement by hand' })
  add(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: AchievementDto,
    @Req() req: Request,
  ) {
    return this.showcase.add(clubId, req.user!.id, dto);
  }

  @Get('clubs/:clubId/achievements/claimable')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Members' competition wins not yet on the club's page",
  })
  claimable(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.showcase.claimable(clubId, req.user!.id);
  }

  @Post('achievements/:id/credit')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Put a member's win on the club's page" })
  credit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreditDto,
    @Req() req: Request,
  ) {
    return this.showcase.credit(id, dto.club_id, req.user!.id);
  }

  @Patch('achievements/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAchievementDto,
    @Req() req: Request,
  ) {
    return this.showcase.update(id, req.user!.id, dto);
  }

  @Delete('achievements/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Take an achievement off the club's page" })
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.showcase.remove(id, req.user!.id);
  }

  @Get('people/:userId/achievements')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "A person's achievements" })
  person(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.showcase.personAchievements(userId);
  }

  @Get('colleges/:slug/achievements')
  @ApiOperation({
    summary: "A college's achievements: its clubs', and its students' wins",
  })
  college(@Param('slug') slug: string) {
    return this.showcase.collegeAchievements(slug);
  }
}
