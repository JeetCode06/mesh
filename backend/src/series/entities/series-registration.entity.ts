import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { EventSeries } from './event-series.entity';
import { User } from '../../users/entities/user.entity';

export enum SeriesRegistrationStatus {
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

/**
 * One row per (series, user) — represents a single enrolment that covers
 * every session in the series.
 *
 * Individual Registration rows per session are still created in the
 * registrations table for per-session QR scanning and attendance tracking.
 * This row is the parent record that tracks the student's overall enrolment.
 */
@Entity('series_registrations')
@Unique(['series_id', 'user_id'])
export class SeriesRegistration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  series_id: string;

  @ManyToOne(() => EventSeries, (s) => s.series_registrations, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'series_id' })
  series: EventSeries;

  @Column()
  user_id: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({
    type: 'enum',
    enum: SeriesRegistrationStatus,
    default: SeriesRegistrationStatus.CONFIRMED,
  })
  status: SeriesRegistrationStatus;

  @CreateDateColumn({ name: 'registered_at' })
  registered_at: Date;
}
