import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SystemConfig } from './entities/system-config.entity';

// In-memory cache TTL — short enough to pick up changes within a minute
// without hammering the DB on every request.
const CACHE_TTL_MS = 60_000;

interface CacheEntry {
  value: string;
  expiresAt: number;
}

@Injectable()
export class SystemConfigService {
  private readonly logger = new Logger(SystemConfigService.name);
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    @InjectRepository(SystemConfig)
    private readonly configRepo: Repository<SystemConfig>,
  ) {}

  /**
   * Reads a config value by key.
   * Returns null if the key does not exist in the DB.
   * Cache miss → DB read → cache write (TTL 60s).
   */
  async get(key: string): Promise<string | null> {
    const cached = this.cache.get(key);
    if (cached && Date.now() < cached.expiresAt) return cached.value;

    try {
      const row = await this.configRepo.findOne({ where: { key } });
      if (!row) return null;
      this.cache.set(key, {
        value: row.value,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return row.value;
    } catch (err: unknown) {
      this.logger.error(
        `Failed to read system_config key "${key}": ${(err as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Upserts a config value and immediately updates the in-memory cache.
   * Intended for SUPERADMIN use via the platform API (no route exposed yet).
   */
  async set(key: string, value: string): Promise<void> {
    await this.configRepo.upsert({ key, value }, ['key']);
    this.cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  /** Invalidate cache for a single key (use after set() in the same request). */
  invalidate(key: string): void {
    this.cache.delete(key);
  }

  // ─── Typed convenience accessors ──────────────────────────────────────────

  /**
   * Returns true when maintenance_mode = 'true'.
   * Replaces the hardcoded boolean in app.controller.ts.
   */
  async isMaintenanceMode(): Promise<boolean> {
    return (await this.get('maintenance_mode')) === 'true';
  }

  /**
   * Returns the minimum required client app version.
   * Falls back to '1.0.0' if the key is missing.
   */
  async getMinAppVersion(): Promise<string> {
    return (await this.get('min_app_version')) ?? '1.0.0';
  }

  async getConfig(key: string): Promise<string | null> {
    return this.get(key);
  }

  async setConfig(key: string, value: string): Promise<void> {
    return this.set(key, value);
  }

  async getAllConfigs(): Promise<Record<string, string>> {
    try {
      const configs = await this.configRepo.find();
      const result: Record<string, string> = {};
      for (const config of configs) {
        result[config.key] = config.value;
      }
      return result;
    } catch (err: unknown) {
      this.logger.error(
        `Failed to read all system configs: ${(err as Error).message}`,
      );
      return {};
    }
  }
}
