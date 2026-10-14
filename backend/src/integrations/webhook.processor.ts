import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import {
  IntegrationsService,
  WEBHOOK_QUEUE,
  WebhookJob,
} from './integrations.service';

/** Delivers queued webhook events; the queue retries failures with backoff. */
@Processor(WEBHOOK_QUEUE, { concurrency: 5 })
export class WebhookProcessor extends WorkerHost {
  constructor(private readonly integrations: IntegrationsService) {
    super();
  }

  async process(job: Job<WebhookJob>): Promise<void> {
    const attempt = job.attemptsMade + 1;
    const final = attempt >= (job.opts.attempts ?? 1);
    await this.integrations.deliver(job.data, attempt, final);
  }
}
