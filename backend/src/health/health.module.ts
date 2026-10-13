import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { HealthController } from './health.controller';
import { RedisHealthIndicator } from './redis.health';

@Module({
  imports: [
    TerminusModule,
    HttpModule, // required by Terminus internals
    TypeOrmModule, // makes TypeOrmHealthIndicator available
    ConfigModule, // RedisHealthIndicator needs ConfigService for host/port
  ],
  controllers: [HealthController],
  // RedisHealthIndicator provided here — self-contained,
  // no import of RedisModule or BullMQ needed (creates its own one-off client)
  providers: [RedisHealthIndicator],
})
export class HealthModule {}
