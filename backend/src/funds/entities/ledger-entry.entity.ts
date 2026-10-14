import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';
import { paise } from './money';
import type { MoneyKind } from './money';

export type LedgerSource = 'manual' | 'registration' | 'reimbursement';

/** One line in a club's books. Payments and reimbursements post themselves. */
@Entity('ledger_entries')
export class LedgerEntry {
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

  @Column({ type: 'varchar', length: 10 })
  kind!: MoneyKind;

  @Column({ length: 60 })
  category!: string;

  @Column({ type: 'bigint', transformer: paise })
  amount_paise!: number;

  @Column({ length: 300 })
  description!: string;

  /** yyyy-mm-dd */
  @Column({ type: 'date' })
  occurred_on!: string;

  @Column({ type: 'text', nullable: true })
  receipt_url!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source!: LedgerSource;

  @Column({ type: 'uuid', nullable: true })
  source_id!: string | null;

  @Column({ type: 'uuid', nullable: true })
  created_by!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator!: User | null;

  @CreateDateColumn()
  created_at!: Date;
}
