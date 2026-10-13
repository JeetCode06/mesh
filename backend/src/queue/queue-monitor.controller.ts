import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { QueueMonitorService } from './queue-monitor.service';

@ApiTags('Queue Monitor')
@ApiBearerAuth()
@Controller('admin/queues')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class QueueMonitorController {
  constructor(private readonly queueMonitor: QueueMonitorService) {}

  @Get()
  @ApiOperation({ summary: 'Get stats for all BullMQ queues' })
  getStats() {
    return this.queueMonitor.getAllStats();
  }

  @Get(':name/failed')
  @ApiOperation({ summary: 'List failed jobs in a queue with pagination' })
  getFailedJobs(
    @Param('name') name: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // validate queue name to prevent injection attacks
    if (!name || name.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      throw new BadRequestException('Invalid queue name');
    }
    try {
      return this.queueMonitor.getFailedJobs(
        name,
        Number(page) || 1,
        Number(limit) || 20,
      );
    } catch (err: unknown) {
      throw new NotFoundException(
        err instanceof Error ? err.message : 'Queue not found',
      );
    }
  }

  // rate limit job retries to prevent spam
  // validate queue name and jobId to prevent injection attacks
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':name/retry/:jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a specific failed job' })
  async retryJob(@Param('name') name: string, @Param('jobId') jobId: string) {
    if (!name || name.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      throw new BadRequestException('Invalid queue name');
    }
    if (!jobId || jobId.length > 100) {
      throw new BadRequestException('Invalid job ID');
    }
    try {
      await this.queueMonitor.retryJob(name, jobId);
      return { message: `Job ${jobId} re-queued successfully`, jobId };
    } catch (err: unknown) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Retry failed',
      );
    }
  }

  // rate limit bulk retry to prevent abuse
  // validate queue name to prevent injection attacks
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':name/retry-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry all failed jobs in a queue' })
  async retryAll(@Param('name') name: string) {
    if (!name || name.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      throw new BadRequestException('Invalid queue name');
    }
    try {
      const count = await this.queueMonitor.retryAll(name);
      return { message: `${count} jobs re-queued`, queue: name, count };
    } catch (err: unknown) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Retry failed',
      );
    }
  }

  // rate limit job removal to prevent spam
  // validate queue name and jobId to prevent injection attacks
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete(':name/failed/:jobId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a failed job from the dead letter queue' })
  async removeFailedJob(
    @Param('name') name: string,
    @Param('jobId') jobId: string,
  ) {
    if (!name || name.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(name)) {
      throw new BadRequestException('Invalid queue name');
    }
    if (!jobId || jobId.length > 100) {
      throw new BadRequestException('Invalid job ID');
    }
    try {
      await this.queueMonitor.removeFailedJob(name, jobId);
      return { message: `Job ${jobId} removed`, jobId };
    } catch (err: unknown) {
      throw new NotFoundException(
        err instanceof Error ? err.message : 'Job not found',
      );
    }
  }
}
