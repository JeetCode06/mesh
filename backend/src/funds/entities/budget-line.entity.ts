import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { paise } from './money';
import type { MoneyKind } from './money';

/** What an event plans to spend or bring in, per category. */
@Entity('budget_lines')
export class BudgetLine {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  event_id!: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event!: Event;

  @Column({ type: 'varchar', length: 10 })
  kind!: MoneyKind;

  @Column({ length: 60 })
  category!: string;

  @Column({ type: 'bigint', transformer: paise })
  planned_paise!: number;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note!: string | null;

  @Column({ type: 'int', default: 0 })
  position!: number;
}
