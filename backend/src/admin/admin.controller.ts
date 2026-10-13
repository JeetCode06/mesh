import type { Response, Request } from 'express';
import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  ParseUUIDPipe,
  UseGuards,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  Res,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    @InjectQueue('certificates') private readonly certificatesQueue: Queue,
  ) {}

  private assertAdmin(req: any) {
    if (!isAdminOrAbove(req.user!.role)) {
      throw new ForbiddenException('Admin access required');
    }
  }

  /** Resolve the effective collegeId: SUPERADMIN uses query param, ADMIN uses JWT. */
  private resolveCollegeId(
    req: any,
    queryCollegeId?: string,
  ): string | undefined {
    if (req.user!.role === UserRole.SUPERADMIN) return queryCollegeId;
    return req.user!.collegeId as string;
  }

  @Get('calendar')
  getMasterCalendar(
    @Req() req: Request,
    @Query('college_id') collegeId?: string,
  ) {
    this.assertAdmin(req);
    return this.adminService.getMasterCalendar(
      this.resolveCollegeId(req, collegeId),
    );
  }

  // v65: now passes collegeId (M4)
  @Get('clubs')
  getClubDirectory(
    @Req() req: Request,
    @Query('college_id') collegeId?: string,
  ) {
    this.assertAdmin(req);
    return this.adminService.getClubDirectory(
      this.resolveCollegeId(req, collegeId),
    );
  }

  // v65: now passes collegeId (M6)
  // rate limit student verification to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('verify-student')
  verifyStudent(@Req() req: Request, @Body('roll_number') rollNumber: string) {
    this.assertAdmin(req);
    return this.adminService.verifyStudent(
      rollNumber,
      req.user!.id,
      req.ip,
      this.resolveCollegeId(req),
    );
  }

  // v65: now passes collegeId (M5)
  @Get('export')
  exportData(
    @Req() req: Request,
    @Query('format') format: 'csv' | 'json' = 'json',
    @Query('year') year?: number,
    @Query('college_id') collegeId?: string,
  ) {
    this.assertAdmin(req);
    return this.adminService.exportData(
      format,
      year,
      this.resolveCollegeId(req, collegeId),
    );
  }

  @Get('dashboard')
  getDashboard(@Req() req: Request, @Query('college_id') collegeId?: string) {
    this.assertAdmin(req);
    return this.adminService.getDashboard(
      this.resolveCollegeId(req, collegeId),
    );
  }

  @Get('export/naac')
  async exportNaac(
    @Req() req: Request,
    @Res() res: Response,
    @Query('college_id') collegeId: string,
    @Query('year') yearStr: string,
  ) {
    this.assertAdmin(req);
    const effectiveCollegeId = this.resolveCollegeId(req, collegeId);
    if (!effectiveCollegeId)
      throw new BadRequestException('college_id is required');

    // Prevent non-SUPERADMIN admins from exporting other colleges' data
    if (
      req.user!.role !== UserRole.SUPERADMIN &&
      req.user!.collegeId !== effectiveCollegeId
    ) {
      throw new ForbiddenException(
        'Can only export NAAC data for your own college',
      );
    }

    const year = parseInt(yearStr ?? String(new Date().getFullYear()), 10);
    if (isNaN(year)) throw new BadRequestException('year must be a number');

    const pdf = await this.adminService.generateNaacPdf(
      effectiveCollegeId,
      year,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="NAAC_5.3_${year}-${year + 1}.pdf"`,
    );
    res.send(pdf);
  }

  // add pagination to failed jobs list to prevent timeout attacks
  @Get('certificates/failed')
  @ApiOperation({
    summary: 'List all permanently failed certificate generation jobs',
  })
  async getFailedCertificateJobs(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.assertAdmin(req);

    // Cap limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);
    const pageNum = Number(page) || 1;
    const skip = (pageNum - 1) * safeLimit;

    const jobs = await this.certificatesQueue.getFailed(skip, safeLimit);
    const totalFailed = await this.certificatesQueue.getFailedCount();

    return {
      data: jobs.map((job) => ({
        jobId: job.id,
        eventId: job.data.eventId,
        registrations: job.data.registrationIds?.length ?? 0,
        attemptsMade: job.attemptsMade,
        failedReason: job.failedReason,
        failedAt: job.finishedOn
          ? new Date(job.finishedOn).toISOString()
          : null,
      })),
      total: totalFailed,
      page: pageNum,
      totalPages: Math.ceil(totalFailed / safeLimit),
    };
  }

  // rate limit job retries to prevent spam
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('certificates/retry/:jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Re-queue a failed certificate job' })
  async retryCertificateJob(
    @Req() req: Request,
    @Param('jobId') jobId: string,
  ) {
    this.assertAdmin(req);
    // validate jobId to prevent injection attacks
    if (!jobId || jobId.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
      throw new BadRequestException('Invalid job ID format');
    }
    const job = await this.certificatesQueue.getJob(jobId);
    if (!job)
      throw new NotFoundException(`No certificate job found with id ${jobId}`);

    // Verify that the job's event belongs to the admin's college
    const eventId = job.data?.eventId;
    if (eventId && req.user!.role !== UserRole.SUPERADMIN) {
      const event = await this.adminService.getEventCollege(eventId);
      if (event && event.college_id !== req.user!.collegeId) {
        throw new ForbiddenException(
          'Cannot retry certificates for events in other colleges',
        );
      }
    }

    const state = await job.getState();
    if (state !== 'failed') {
      throw new BadRequestException(
        `Job ${jobId} is in state '${state}' — only failed jobs can be retried.`,
      );
    }
    await job.retry();
    return {
      message: `Job ${jobId} re-queued successfully.`,
      jobId,
      eventId: job.data.eventId,
    };
  }

  // rate limit token revocation to prevent denial of service
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('revoke-all-tokens/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions for a user' })
  revokeAllTokens(
    @Req() req: Request,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    this.assertAdmin(req);
    return this.adminService.revokeAllTokens(userId, req.user!.id, req.ip);
  }
}
