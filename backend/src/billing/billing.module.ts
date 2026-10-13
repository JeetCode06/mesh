import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { CollegeSubscription } from './entities/college-subscription.entity';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import { CollegeFeature } from './entities/college-feature.entity';
import { FeatureFlagService } from './feature-flag.service';
import { UsageLimitsService } from './usage-limits.service';
import { BillingService } from './billing.service';
import { BillingController } from './billing.controller';
import { Event } from '../events/entities/event.entity';
import { RedisModule } from '../redis/redis.module';

@Module({
  imports: [
    ConfigModule, // Required by BillingService (Razorpay init) and BillingController (webhook secret)
    TypeOrmModule.forFeature([
      CollegeSubscription,
      SubscriptionPlan,
      CollegeFeature,
      Event,
    ]),
    BullModule.registerQueue({ name: 'emails' }),
    RedisModule,
  ],
  controllers: [BillingController],
  providers: [FeatureFlagService, UsageLimitsService, BillingService],
  exports: [FeatureFlagService, UsageLimitsService, BillingService],
})
export class BillingModule {}
