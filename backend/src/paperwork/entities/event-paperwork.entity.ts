import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';

/** Where a piece of paperwork is on its way to a signature. */
export enum PaperworkStatus {
  NOT_STARTED = 'not_started',
  LETTER_READY = 'letter_ready',
  SUBMITTED = 'submitted',
  SIGNED = 'signed',
  REJECTED = 'rejected',
}

/** Statuses that still need someone to do something. */
export const OPEN_STATUSES = [
  PaperworkStatus.NOT_STARTED,
  PaperworkStatus.LETTER_READY,
  PaperworkStatus.SUBMITTED,
  PaperworkStatus.REJECTED,
];

/**
 * One signature an event needs. Copied from a kit (or added by hand), so a
 * kit can change without touching events already planned.
 */
@Entity('event_paperwork')
export class EventPaperwork {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  event_id!: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event!: Event;

  @Column({ length: 120 })
  title!: string;

  @Column({ length: 80 })
  signer!: string;

  @Column({ default: true })
  mandatory!: boolean;

  @Column({ type: 'varchar', length: 20, default: PaperworkStatus.NOT_STARTED })
  status!: PaperworkStatus;

  @Column({ type: 'timestamp', nullable: true })
  due_at!: Date | null;

  /** The member chasing this signature. */
  @Column({ type: 'uuid', nullable: true })
  assignee_id!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assignee_id' })
  assignee!: User | null;

  @Column({ type: 'text', nullable: true })
  letter_template!: string | null;

  /** Link to the uploaded signed copy (a private document). */
  @Column({ type: 'text', nullable: true })
  signed_scan_url!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'timestamp', nullable: true })
  signed_at!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  last_reminded_at!: Date | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
