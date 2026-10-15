import { Injectable, Logger } from '@nestjs/common';
import {
  HealthIndicator,
  HealthIndicatorResult,
  HealthCheckError,
} from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisHealthIndicator extends HealthIndicator {
  private readonly logger = new Logger(RedisHealthIndicator.name);

  constructor(private readonly configService: ConfigService) {
    super();
  }

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const host = this.configService.get<string>('REDIS_HOST') ?? 'localhost';
    const port = this.configService.get<number>('REDIS_PORT') ?? 6379;

    const client = new Redis({
      host,
      port,
      db: Number(this.configService.get<string>('REDIS_DB') ?? 0),
      connectTimeout: 2000,
      commandTimeout: 2000,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false,
    });

    try {
      await client.connect();
      const pong = await client.ping();

      if (pong !== 'PONG') {
        throw new Error(`Unexpected PING response: ${pong}`);
      }

      return this.getStatus(key, true, { host, port });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Redis health check failed: ${message}`);
      throw new HealthCheckError(
        'Redis check failed',
        this.getStatus(key, false, { host, port, error: message }),
      );
    } finally {
      client.disconnect();
    }
  }
}
