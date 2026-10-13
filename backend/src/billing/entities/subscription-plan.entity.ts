import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { PlanFeatureMap } from '../../common/enums/plan-feature.enum';

@Entity('subscription_plans')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 50 })
  name: string;

  @Column({ name: 'price_inr_monthly', default: 0 })
  priceInrMonthly: number;

  @Column({ name: 'max_events_per_month', default: 10 })
  maxEventsPerMonth: number;

  @Column({ name: 'max_students', default: 500 })
  maxStudents: number;

  // PlanFeatureMap imported as `type` only — use Record<string, boolean> here
  // to avoid emitDecoratorMetadata serialization error with isolatedModules.
  @Column({ type: 'jsonb', default: {} })
  features: Record<string, boolean> & PlanFeatureMap;

  @Column({ name: 'trial_days', default: 0 })
  trialDays: number;

  // Added by migration 1773900000006-AddIsActiveToPlan
  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  // Added by migration 1773900000007-AddRazorpayPlanIdToSubscriptionPlans.
  // Lazily populated on first college upgrade to this plan.
  // NULL for TRIAL (not a paid plan — no Razorpay Plan object needed).
  // Explicit type: 'varchar' to avoid DataTypeNotSupportedError on string | null.
  @Column({
    name: 'razorpay_plan_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  razorpayPlanId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
