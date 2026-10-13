import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PlanFeature } from '../../common/enums/plan-feature.enum';

@Entity('college_features')
export class CollegeFeature {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'college_id' })
  collegeId: string;

  // Stored as VARCHAR(100) — not a Postgres enum — so new PlanFeature values
  // can be added without an ALTER TYPE migration (see migration 1773900000003).
  @Column({ type: 'varchar', length: 100 })
  feature: PlanFeature;

  // Default false: this table holds explicit overrides. A missing row means
  // "defer to plan default", not "enabled". Setting enabled=true here grants
  // a feature above what the plan includes.
  @Column({ default: false })
  enabled: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
