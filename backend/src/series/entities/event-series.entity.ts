import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';

// Forward-reference imports — circular deps with Event and SeriesRegistration
// are resolved by the () => ClassName pattern in TypeORM decorators.
// This mirrors the existing Club ↔ Event circular dependency already in the codebase.
import { Event } from '../../events/entities/event.entity';
import { SeriesRegistration } from './series-registration.entity';

export enum RecurrenceType {
  WEEKLY = 'WEEKLY',
  BIWEEKLY = 'BIWEEKLY',
  CUSTOM = 'CUSTOM',
}

/**
 * Shape of the recurrence JSONB column.
 * Stored with enough info to audit how sessions were generated; child Event
 * rows carry the authoritative start/end times.
 *
 * WEEKLY/BIWEEKLY:
 *   { type, first_session_start, session_duration_minutes, end_date }
 *
 * CUSTOM:
 *   { type, session_dates: string[], session_duration_minutes }
 */
export interface RecurrenceConfig {
  type: RecurrenceType;
  /** ISO-8601 datetime — first session start. Required for WEEKLY/BIWEEKLY. */
  first_session_start?: string;
  /** Minutes per session. Required for all types. */
  session_duration_minutes?: number;
  /** ISO date (YYYY-MM-DD) — last allowed session date. Required for WEEKLY/BIWEEKLY. */
  end_date?: string;
  /** ISO-8601 datetimes — explicit session starts. Required for CUSTOM. */
  session_dates?: string[];
}

@Entity('event_series')
export class EventSeries {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  club_id: string;

  @ManyToOne(() => Club, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /**
   * Recurrence rule stored as JSONB.
   * Used to audit how the series was configured; child Event rows hold the
   * authoritative session times.
   */
  @Column({ type: 'jsonb' })
  recurrence: RecurrenceConfig;

  /**
   * When true, a single certificate summarising attendance across all sessions
   * (X of Y attended) is generated after the series ends.
   * Triggered manually by the club lead via POST /series/:id/certificates.
   */
  @Column({ default: false })
  certificate_at_end: boolean;

  @OneToMany(() => Event, (e) => e.series)
  events: Event[];

  @OneToMany(() => SeriesRegistration, (r) => r.series)
  series_registrations: SeriesRegistration[];

  @CreateDateColumn()
  created_at: Date;
}
