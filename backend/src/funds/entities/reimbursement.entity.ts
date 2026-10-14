import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';
import { paise } from './money';

export type ReimbursementStatus = 'pending' | 'approved' | 'rejected' | 'paid';

/** A member spent their own money for the club and wants it back. */
@Entity('reimbursements')
export class Reimbursement {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  club_id!: string;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club!: Club;

  @Column({ type: 'uuid', nullable: true })
  event_id!: string | null;

  @ManyToOne(() => Event, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'event_id' })
  event!: Event | null;

  @Column({ type: 'uuid', nullable: true })
  requester_id!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requester_id' })
  requester!: User | null;

  @Column({ type: 'bigint', transformer: paise })
  amount_paise!: number;

  @Column({ length: 60 })
  category!: string;

  @Column({ length: 300 })
  description!: string;

  @Column({ type: 'text', nullable: true })
  receipt_url!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status!: ReimbursementStatus;

  @Column({ type: 'uuid', nullable: true })
  decided_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  decided_at!: Date | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  decision_note!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  paid_at!: Date | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
