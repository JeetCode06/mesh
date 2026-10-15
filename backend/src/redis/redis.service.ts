import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client!: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    this.client = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      db: Number(this.configService.get<string>('REDIS_DB') ?? 0),
      lazyConnect: true,
    });
    this.client.on('error', (err: Error) =>
      this.logger.error('Redis error', err),
    );
  }

  async onModuleDestroy() {
    await this.client.quit();
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await this.client.setex(key, ttlSeconds, value);
      } else {
        await this.client.set(key, value);
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Redis set failed for key ${key}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch (err: unknown) {
      this.logger.warn(
        `Redis get failed for key ${key}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (err: unknown) {
      this.logger.warn(
        `Redis del failed for key ${key}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
