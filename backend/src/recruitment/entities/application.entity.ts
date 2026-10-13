import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { ApplicationPeriod } from './application-period.entity';
import { User } from '../../users/entities/user.entity';

export enum ApplicationStatus {
  PENDING = 'PENDING',
  SHORTLISTED = 'SHORTLISTED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
}

@Entity('applications')
@Unique(['application_period_id', 'user_id'])
export class Application {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  application_period_id: string;

  @ManyToOne(() => ApplicationPeriod, (p) => p.applications, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'application_period_id' })
  period: ApplicationPeriod;

  @Column()
  user_id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  applicant: User;

  /**
   * Key-value map of applicant answers, keyed by form field name.
   * e.g. { "Why do you want to join?": "I love music." }
   */
  @Column({ type: 'jsonb', default: {} })
  answers: Record<string, unknown>;

  @Column({
    type: 'enum',
    enum: ApplicationStatus,
    default: ApplicationStatus.PENDING,
  })
  status: ApplicationStatus;

  @Column({ type: 'text', nullable: true })
  reviewer_note: string | null;

  /** SET NULL on user delete — preserves audit trail on the row. */
  @Column({ type: 'uuid', nullable: true })
  reviewed_by: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer: User | null;

  @Column({ type: 'timestamp', nullable: true })
  reviewed_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}
