import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SubscriptionPlan } from './subscription-plan.entity';

// ─────────────────────────────────────────────────────────────────────────────
// IMPORTANT: These values must match the college_subscription_status_enum
// created by migration 1773900000002-CreateCollegeSubscriptions.
//
// DO NOT add values here without a corresponding:
//   ALTER TYPE college_subscription_status_enum ADD VALUE '...'
// migration. TypeORM will throw DataTypeNotSupportedError on startup if
// the enum contains a value the DB type does not know about.
// ─────────────────────────────────────────────────────────────────────────────
export enum SubscriptionStatus {
  TRIAL = 'TRIAL',
  ACTIVE = 'ACTIVE',
  PAST_DUE = 'PAST_DUE',
  CANCELLED = 'CANCELLED',
}

@Entity('college_subscriptions')
export class CollegeSubscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'college_id' })
  collegeId: string;

  @Column({ name: 'plan_id' })
  planId: string;

  @ManyToOne(() => SubscriptionPlan, { eager: true })
  @JoinColumn({ name: 'plan_id' })
  plan: SubscriptionPlan;

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.TRIAL,
  })
  status: SubscriptionStatus;

  // ── CRITICAL: column names must match migration 1773900000002 exactly ──
  // The migration created period_start / period_end (NOT NULL).
  // Using starts_at / ends_at here caused every insert to fail.
  @Column({ name: 'period_start', type: 'timestamp' })
  periodStart: Date;

  @Column({ name: 'period_end', type: 'timestamp' })
  periodEnd: Date;

  @Column({ name: 'trial_ends_at', type: 'timestamp', nullable: true })
  trialEndsAt: Date | null;

  // Explicit type: 'varchar' — avoids the DataTypeNotSupportedError that
  // occurs when TypeORM infers `string | null` as Object.
  @Column({
    name: 'razorpay_subscription_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  razorpaySubscriptionId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
