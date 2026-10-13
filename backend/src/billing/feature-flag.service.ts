import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RedisService } from '../redis/redis.service';
import {
  CollegeSubscription,
  SubscriptionStatus,
} from './entities/college-subscription.entity';
import { CollegeFeature } from './entities/college-feature.entity';
import { PlanFeature } from '../common/enums/plan-feature.enum';

const CACHE_TTL_SECONDS = 300; // 5 minutes

@Injectable()
export class FeatureFlagService {
  constructor(
    @InjectRepository(CollegeSubscription)
    private readonly subscriptionRepo: Repository<CollegeSubscription>,

    @InjectRepository(CollegeFeature)
    private readonly featureRepo: Repository<CollegeFeature>,

    private readonly redisService: RedisService,
  ) {}

  /**
   * Checks whether a feature is available for a college.
   *
   * Resolution order:
   *   1. Redis cache (5-min TTL) — avoids DB hit on every request
   *   2. college_features override row — per-college manual toggle
   *   3. subscription plan's features JSONB — plan-level default
   *   4. No active subscription → false
   */
  async isEnabled(collegeId: string, feature: PlanFeature): Promise<boolean> {
    const cacheKey = `ff:${collegeId}:${feature}`;

    try {
      const cached = await this.redisService.get(cacheKey);
      if (cached !== null) return cached === '1';
    } catch {
      // Redis unavailable — fall through to DB
    }

    const result = await this.resolveFromDb(collegeId, feature);

    try {
      await this.redisService.set(
        cacheKey,
        result ? '1' : '0',
        CACHE_TTL_SECONDS,
      );
    } catch {
      // Cache write failure is non-fatal
    }

    return result;
  }

  /** Call after any subscription or feature-override change to clear stale cache. */
  async invalidateCache(collegeId: string): Promise<void> {
    for (const feature of Object.values(PlanFeature)) {
      try {
        await this.redisService.del(`ff:${collegeId}:${feature}`);
      } catch {
        // Non-fatal
      }
    }
  }

  /** Returns the plan name for a college's active subscription, or null. */
  async getActivePlanName(collegeId: string): Promise<string | null> {
    const sub = await this.getActiveSubscription(collegeId);
    return sub?.plan?.name ?? null;
  }

  async getActiveSubscription(
    collegeId: string,
  ): Promise<CollegeSubscription | null> {
    return this.subscriptionRepo.findOne({
      where: [
        { collegeId, status: SubscriptionStatus.TRIAL },
        { collegeId, status: SubscriptionStatus.ACTIVE },
        { collegeId, status: SubscriptionStatus.PAST_DUE },
      ],
      relations: ['plan'],
      order: { createdAt: 'DESC' },
    });
  }

  // ─── private ──────────────────────────────────────────────────────────────

  private async resolveFromDb(
    collegeId: string,
    feature: PlanFeature,
  ): Promise<boolean> {
    // Check per-college override first
    const override = await this.featureRepo.findOne({
      where: { collegeId, feature },
    });
    if (override) return override.enabled;

    // Fall back to plan default
    const sub = await this.getActiveSubscription(collegeId);
    if (!sub) return false;

    // Expired trial — deny even if plan says true
    if (
      sub.status === SubscriptionStatus.TRIAL &&
      sub.trialEndsAt &&
      new Date() > sub.trialEndsAt
    ) {
      return false;
    }

    return sub.plan.features[feature] ?? false;
  }
}
