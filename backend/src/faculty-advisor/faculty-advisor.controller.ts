import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Param,
  Body,
  Query,
  Req,
  Res,
  UseGuards,
  ForbiddenException,
  ParseUUIDPipe,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { FacultyAdvisorService } from './faculty-advisor.service';
import {
  AssignFacultyAdvisorDto,
  ReviewDisputeDto,
} from './dto/faculty-advisor.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Faculty Advisor')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class FacultyAdvisorController {
  constructor(private readonly faService: FacultyAdvisorService) {}

  // rate limit faculty advisor assignments to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('admin/faculty-advisors')
  assign(@Req() req: Request, @Body() dto: AssignFacultyAdvisorDto) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.faService.assign(dto, req.user!.id, req.ip);
  }

  // paginated
  @Get('admin/faculty-advisors')
  listAll(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.faService.listAll(Number(page) || 1, Number(limit) || 20);
  }

  // rate limit faculty advisor removal to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete('admin/faculty-advisors/:id')
  remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    if (!isAdminOrAbove(req.user!.role)) throw new ForbiddenException();
    return this.faService.remove(id);
  }

  // college isolation for dispute queries
  @Get('faculty/disputes/pending')
  getPending(@Req() req: Request) {
    if (
      req.user!.role !== UserRole.FACULTY_ADVISOR &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException();
    }
    // Non-superadmin FAs only see disputes from their own college
    const collegeId =
      req.user!.role === UserRole.SUPERADMIN
        ? undefined
        : (req.user!.collegeId ?? undefined);
    return this.faService.getPendingDisputes(
      req.user!.id,
      req.user!.role,
      collegeId,
    );
  }

  // rate limit dispute reviews to prevent spam
  // college isolation for dispute reviews
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Patch('faculty/disputes/:id')
  review(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviewDisputeDto,
  ) {
    if (
      req.user!.role !== UserRole.FACULTY_ADVISOR &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException();
    }
    // Non-superadmin FAs can only review disputes from their own college
    const collegeId =
      req.user!.role === UserRole.SUPERADMIN
        ? undefined
        : (req.user!.collegeId ?? undefined);
    return this.faService.reviewDispute(
      id,
      req.user!.id,
      dto,
      req.ip,
      req.user!.role,
      collegeId,
    );
  }

  @Get('faculty/students/:studentId/annexure-iii')
  async downloadAnnexureIII(
    @Req() req: Request,
    @Res() res: Response,
    @Param('studentId', ParseUUIDPipe) studentId: string,
  ) {
    if (
      req.user!.role !== UserRole.FACULTY_ADVISOR &&
      !isAdminOrAbove(req.user!.role)
    ) {
      throw new ForbiddenException();
    }
    const collegeId =
      req.user!.role === UserRole.SUPERADMIN
        ? undefined
        : (req.user!.collegeId ?? undefined);

    const { buffer, filename } = await this.faService.generateAnnexureIII(
      studentId,
      req.user!.id,
      req.user!.role,
      collegeId,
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
