import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  TypeOrmHealthIndicator,
  MemoryHealthIndicator,
} from '@nestjs/terminus';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RedisHealthIndicator } from './redis.health';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
    private memory: MemoryHealthIndicator,
    // Redis connectivity check added
    private redis: RedisHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({
    summary: 'Health check — used by load balancers and uptime monitors',
    description:
      'Returns 200 if all systems healthy, 503 if any check fails. Checks: DB ping, Redis ping, heap memory < 512MB, RSS < 1GB.',
  })
  check() {
    return this.health.check([
      // Database ping
      () => this.db.pingCheck('database'),

      // Redis ping — surfaces Redis outages before they
      // silently break QR scanning, certificate queues, and email jobs
      () => this.redis.isHealthy('redis'),

      // Heap must stay under 512MB
      () => this.memory.checkHeap('memory_heap', 512 * 1024 * 1024),

      // RSS must stay under 1GB
      () => this.memory.checkRSS('memory_rss', 1024 * 1024 * 1024),
    ]);
  }
}
