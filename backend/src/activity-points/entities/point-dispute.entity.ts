import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Club } from '../../clubs/entities/club.entity';
import { ActivityCategory } from './activity-point-rule.entity';

export enum DisputeStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('point_disputes')
export class PointDispute {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  user_id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  student: User;

  @Column({ nullable: true, type: 'varchar' })
  faculty_advisor_id: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'faculty_advisor_id' })
  faculty_advisor: User | null;

  @Column({ type: 'text' })
  activity_details: string;

  // S3 URL of uploaded certificate / screenshot (blank for system-generated membership confirmations)
  @Column({ default: '' })
  proof_url: string;

  // Must match an ActivityPointRule.activity_type
  @Column()
  claimed_activity_type: string;

  // Derived from the rule at claim time — stored so it survives rule edits
  @Column({ type: 'enum', enum: ActivityCategory })
  category: ActivityCategory;

  @Column({ type: 'enum', enum: DisputeStatus, default: DisputeStatus.PENDING })
  status: DisputeStatus;

  // FA can override the rule-based point value
  @Column({ type: 'int', nullable: true })
  override_points: number | null;

  @Column({ nullable: true, type: 'text' })
  reviewer_note: string | null;

  // For club membership semester claims: links back to the specific club
  @Column({ nullable: true, type: 'uuid' })
  club_id: string | null;

  @ManyToOne(() => Club, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'club_id' })
  club: Club | null;

  // Semester tag for recurring per-semester claims (e.g. club_member, club_office_bearer).
  // Format: "YYYY-odd" | "YYYY-even"  e.g. "2025-odd"
  // Null for one-off activity claims.
  @Column({ nullable: true, type: 'varchar', length: 20 })
  semester: string | null;

  // Set by club lead to confirm the student was actually active this semester.
  // Null = not yet reviewed by lead, true = lead confirmed, false = lead rejected.
  @Column({ nullable: true, type: 'boolean' })
  lead_verified: boolean | null;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
