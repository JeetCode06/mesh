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
  ForbiddenException,
  NotFoundException,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AnnouncementsService } from './announcements.service';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';
import { CohortBroadcastDto } from './dto/cohort-broadcast.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { FacultyAdvisorService } from '../faculty-advisor/faculty-advisor.service';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Announcements')
@Controller('announcements')
export class AnnouncementsController {
  constructor(
    private readonly announcementsService: AnnouncementsService,
    private readonly faService: FacultyAdvisorService,
    private readonly usersService: UsersService,
    private readonly firebaseService: FirebaseService,
  ) {}

  // scope findAll by college
  // add pagination to prevent large query result sets
  // require authentication to prevent public enumeration
  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  findAll(
    @Query('club_id') clubId?: string,
    @Query('college_id') collegeIdParam?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req?: Request,
  ) {
    const user = (req as any)?.user;
    const collegeId =
      user?.role === UserRole.SUPERADMIN
        ? collegeIdParam
        : (user?.collegeId ?? collegeIdParam);

    // Cap limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 100);

    return this.announcementsService.findAll(
      clubId,
      collegeId,
      Number(page) || 1,
      safeLimit,
    );
  }

  // add IDOR prevention by scoping to user's college
  @Get(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const announcement = await this.announcementsService.findOne(id);
    const user = req.user;
    if (
      user?.collegeId &&
      announcement.college_id !== user.collegeId &&
      user.role !== UserRole.SUPERADMIN
    ) {
      throw new ForbiddenException('Access denied');
    }
    return announcement;
  }

  // pass collegeId on create
  // rate limit announcement creation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  create(@Body() dto: CreateAnnouncementDto, @Req() req: Request) {
    return this.announcementsService.create(
      dto,
      req.user!.id,
      req.user!.collegeId as string,
    );
  }

  // PATCH endpoint using existing UpdateAnnouncementDto
  // rate limit announcement updates to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAnnouncementDto,
    @Req() req: Request,
  ) {
    const announcement = await this.announcementsService.findOne(id);
    if (
      announcement.posted_by !== req.user!.id &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException(
        'Only the author or an admin may update this announcement',
      );
    }
    return this.announcementsService.update(id, dto);
  }

  // rate limit announcement deletion to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const announcement = await this.announcementsService.findOne(id);
    if (!announcement) {
      throw new NotFoundException('Announcement not found');
    }
    if (
      announcement.posted_by !== req.user!.id &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException(
        'Only the author or an admin may delete this announcement',
      );
    }
    return this.announcementsService.remove(id);
  }

  // use batch sendToMany instead of sequential sendToDevice
  // pass collegeId to scope cohort tokens
  // rate limit cohort broadcasts to prevent spam
  // SUPERADMIN must explicitly specify college_id; no broadcasting to all colleges
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('cohort')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  async broadcastToCohort(
    @Body() dto: CohortBroadcastDto,
    @Req() req: Request,
  ) {
    if (
      !isAdminOrAbove(req.user!.role) &&
      req.user!.role !== UserRole.FACULTY_ADVISOR
    ) {
      throw new ForbiddenException();
    }

    if (req.user!.role === UserRole.FACULTY_ADVISOR) {
      const cohorts = await this.faService.getCohorts(req.user!.id);
      const allowed = cohorts.some(
        (c: { department: string; batch_year: number }) =>
          c.department === dto.department && c.batch_year === dto.batch_year,
      );
      if (!allowed) throw new ForbiddenException('Not your assigned cohort');
    }

    // Determine collegeId based on role and required college_id parameter
    let collegeId: string;
    if (req.user!.role === UserRole.SUPERADMIN) {
      // SUPERADMIN must explicitly specify college_id to prevent accidental broadcast to all colleges
      if (!dto.college_id) {
        throw new ForbiddenException(
          'SUPERADMIN must specify college_id to scope broadcast to specific college',
        );
      }
      collegeId = dto.college_id;
    } else {
      // ADMIN and COLLEGE_ADMIN must broadcast only to their own college
      collegeId = req.user!.collegeId as string;
      if (dto.college_id && dto.college_id !== collegeId) {
        throw new ForbiddenException('Can only broadcast to your own college');
      }
    }

    const tokens = await this.usersService.findTokensByCohort(
      dto.department,
      dto.batch_year,
      collegeId,
    );

    // use batch sendToMany (500-token batches) instead of sequential loop
    let sent = 0;
    if (tokens.length > 0) {
      try {
        await this.firebaseService.sendToMany(tokens, dto.title, dto.body);
        sent = tokens.length;
      } catch {
        // Fallback: if sendToMany isn't available, use sequential
        for (const token of tokens) {
          try {
            await this.firebaseService.sendToDevice(token, dto.title, dto.body);
            sent++;
          } catch {
            // non-fatal
          }
        }
      }
    }

    return {
      message: `Broadcast sent to ${dto.department} ${dto.batch_year} cohort`,
      tokens_found: tokens.length,
      pushes_sent: sent,
    };
  }
}
