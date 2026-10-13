import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue, Job } from 'bullmq';

export interface QueueStats {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

export interface FailedJobInfo {
  jobId: string | undefined;
  name: string;
  data: Record<string, unknown>;
  attemptsMade: number;
  failedReason: string;
  failedAt: string | null;
}

@Injectable()
export class QueueMonitorService implements OnModuleInit {
  private readonly logger = new Logger(QueueMonitorService.name);
  private readonly queues: Queue[];

  constructor(
    @InjectQueue('certificates') private readonly certificatesQueue: Queue,
    @InjectQueue('emails') private readonly emailsQueue: Queue,
    @InjectQueue('reminders') private readonly remindersQueue: Queue,
  ) {
    this.queues = [certificatesQueue, emailsQueue, remindersQueue];
  }

  onModuleInit(): void {
    for (const queue of this.queues) {
      (queue as any).on('failed', (job: Job | undefined, err: Error) => {
        this.logger.error(
          {
            queue: queue.name,
            jobId: job?.id,
            jobName: job?.name,
            data: job?.data,
            attempts: job?.attemptsMade,
            error: err.message,
          },
          `Job failed in ${queue.name} queue`,
        );
      });

      (queue as any).on('stalled', (jobId: string) => {
        this.logger.warn(
          { queue: queue.name, jobId },
          `Stalled job in ${queue.name} queue`,
        );
      });

      (queue as any).on('error', (err: Error) => {
        this.logger.error(
          { queue: queue.name, error: err.message },
          `Queue error in ${queue.name}`,
        );
      });
    }
  }

  async getAllStats(): Promise<QueueStats[]> {
    const stats: QueueStats[] = [];
    for (const queue of this.queues) {
      const counts = await queue.getJobCounts(
        'waiting',
        'active',
        'completed',
        'failed',
        'delayed',
      );
      stats.push({
        name: queue.name,
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        completed: counts.completed ?? 0,
        failed: counts.failed ?? 0,
        delayed: counts.delayed ?? 0,
      });
    }
    return stats;
  }

  async getFailedJobs(
    queueName: string,
    page = 1,
    limit = 20,
  ): Promise<{ data: FailedJobInfo[]; total: number }> {
    const queue = this.findQueue(queueName);
    const start = (page - 1) * limit;
    const end = start + limit - 1;

    const failed = await queue.getFailed(start, end);
    const total = (await queue.getJobCounts('failed')).failed ?? 0;

    return {
      total,
      data: failed.map((job) => ({
        jobId: job.id,
        name: job.name,
        data: job.data,
        attemptsMade: job.attemptsMade,
        failedReason: job.failedReason ?? 'Unknown',
        failedAt: job.finishedOn
          ? new Date(job.finishedOn).toISOString()
          : null,
      })),
    };
  }

  async retryJob(queueName: string, jobId: string): Promise<void> {
    const queue = this.findQueue(queueName);
    const job = await queue.getJob(jobId);
    if (!job) throw new Error(`Job ${jobId} not found in ${queueName} queue`);

    const state = await job.getState();
    if (state !== 'failed')
      throw new Error(
        `Job ${jobId} is in state '${state}' — only failed jobs can be retried`,
      );

    await job.retry();
  }

  async retryAll(queueName: string): Promise<number> {
    const queue = this.findQueue(queueName);
    const failed = await queue.getFailed();
    let count = 0;
    for (const job of failed) {
      await job.retry();
      count++;
    }
    return count;
  }

  async removeFailedJob(queueName: string, jobId: string): Promise<void> {
    const queue = this.findQueue(queueName);
    const job = await queue.getJob(jobId);
    if (!job) throw new Error(`Job ${jobId} not found in ${queueName} queue`);
    await job.remove();
  }

  private findQueue(name: string): Queue {
    const queue = this.queues.find((q) => q.name === name);
    if (!queue)
      throw new Error(
        `Queue '${name}' not found. Available: ${this.queues.map((q) => q.name).join(', ')}`,
      );
    return queue;
  }
}
