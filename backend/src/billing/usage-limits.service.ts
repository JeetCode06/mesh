import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Event } from '../events/entities/event.entity';
import {
  CollegeSubscription,
  SubscriptionStatus,
} from './entities/college-subscription.entity';
import { PLAN_LIMITS } from '../common/enums/plan-feature.enum';

@Injectable()
export class UsageLimitsService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(CollegeSubscription)
    private readonly subscriptionRepo: Repository<CollegeSubscription>,
  ) {}

  /**
   * Returns true if the college has capacity to create one more event this month.
   * Called before event creation in events.service.ts.
   */
  async checkEventLimit(
    collegeId: string,
  ): Promise<{ allowed: boolean; used: number; limit: number }> {
    const limits = await this.getPlanLimits(collegeId);

    if (limits.maxEventsPerMonth >= 999999) {
      return { allowed: true, used: 0, limit: limits.maxEventsPerMonth };
    }

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const used = await this.eventRepo
      .createQueryBuilder('event')
      .where('event.college_id = :collegeId', { collegeId })
      .andWhere('event.created_at >= :startOfMonth', { startOfMonth })
      .andWhere('event.deleted_at IS NULL')
      .getCount();

    return {
      allowed: used < limits.maxEventsPerMonth,
      used,
      limit: limits.maxEventsPerMonth,
    };
  }

  /**
   * Returns true if the college is within its student cap.
   * A "student" is a verified user with college_id pointing to this college.
   * Called lazily (not on every signup) — checked at event registration.
   */
  async checkStudentLimit(
    collegeId: string,
    currentStudentCount: number,
  ): Promise<{ allowed: boolean; limit: number }> {
    const limits = await this.getPlanLimits(collegeId);
    return {
      allowed: currentStudentCount < limits.maxStudents,
      limit: limits.maxStudents,
    };
  }

  /**
   * Returns estimated storage used by the college in megabytes.
   * Based on certificate count (avg 200KB each) + event poster count (avg 500KB each).
   * A proper implementation would use S3 ListObjectsV2 with prefix filtering,
   * but that is expensive at scale — a tracked column would be the better approach.
   */
  async getStorageUsed(collegeId: string): Promise<{ estimatedMb: number }> {
    const eventCount = await this.eventRepo
      .createQueryBuilder('event')
      .where('event.college_id = :collegeId', { collegeId })
      .andWhere('event.poster_url IS NOT NULL')
      .getCount();

    // Rough estimate: 500KB per poster, 200KB per certificate PDF
    const estimatedMb = Math.round(eventCount * 0.5 * 10) / 10;
    return { estimatedMb };
  }

  // ─── private ──────────────────────────────────────────────────────────────

  private async getPlanLimits(
    collegeId: string,
  ): Promise<{ maxEventsPerMonth: number; maxStudents: number }> {
    const sub = await this.subscriptionRepo.findOne({
      where: [
        { collegeId, status: SubscriptionStatus.TRIAL },
        { collegeId, status: SubscriptionStatus.ACTIVE },
        { collegeId, status: SubscriptionStatus.PAST_DUE },
      ],
      relations: ['plan'],
      order: { createdAt: 'DESC' },
    });

    if (!sub) {
      // No subscription — apply the most restrictive defaults
      return PLAN_LIMITS.STARTER;
    }

    return {
      maxEventsPerMonth: sub.plan.maxEventsPerMonth,
      maxStudents: sub.plan.maxStudents,
    };
  }
}
