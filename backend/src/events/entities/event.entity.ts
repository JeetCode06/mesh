import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
  DeleteDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { Category } from '../../categories/entities/category.entity';
import { VenueRoom } from '../../venues/entities/venue.entity';
import type { FormQuestion } from '../../common/forms/form';
import { Registration } from '../../registrations/entities/registration.entity';
import { EventSeries } from '../../series/entities/event-series.entity';
import { EventAudience } from '../event-audience';
import { Fest } from '../../fests/entities/fest.entity';

/** Who can find the event: everyone, the club's members, or link holders. */
export enum EventVisibility {
  PUBLIC = 'public',
  MEMBERS = 'members',
  LINK = 'link',
}

export interface EventContact {
  name: string;
  role?: string;
  phone?: string;
  email?: string;
}

export enum EventStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  CANCELLED = 'cancelled',
  COMPLETED = 'completed',
}

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ nullable: true })
  poster_url: string;

  @Column({ type: 'timestamp' })
  start_time: Date;

  @Column({ type: 'timestamp' })
  end_time: Date;

  @Column({ nullable: true })
  venue: string;

  @Column({ nullable: true })
  capacity: number;

  // denormalized counter for atomic capacity checks via CTE-based INSERT
  @Column({ default: 0 })
  registered_count: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  price: number;

  @Column({ default: false })
  allow_teams: boolean;

  @Column({ default: 1 })
  max_team_size: number;

  @Column({
    type: 'enum',
    enum: EventStatus,
    default: EventStatus.DRAFT,
  })
  status: EventStatus;

  @Column({ nullable: true, unique: true })
  deep_link_slug: string;

  @ManyToOne(() => Club, (club) => club.events, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @Column()
  club_id: string;

  // denormalized from club.college_id to avoid triple JOIN on every list query.
  // Backfilled by migration 1773800000001-AddCollegeIdToEvents.
  @Column({ name: 'college_id', type: 'uuid' })
  college_id: string;

  @ManyToOne(() => Category, { nullable: true })
  @JoinColumn({ name: 'category_id' })
  category: Category;

  @Column({ nullable: true })
  category_id: string;

  @OneToMany(() => Registration, (r) => r.event)
  registrations: Registration[];

  /**
   * Event Series.
   * Non-null only for child events belonging to a recurring series.
   * Added by migration 1773960000003-CreateEventSeriesTables.
   */
  @Column({ type: 'uuid', nullable: true })
  series_id: string | null;

  @ManyToOne(() => EventSeries, (s) => s.events, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'series_id' })
  series: EventSeries | null;

  /**
   * Guest / Inter-College Attendees.
   * When true, POST /events/:id/guest-register is open to external students.
   * Only available on GROWTH / ENTERPRISE plans (enforced in GuestsService).
   * Added by migration 1774100000001-CreateGuestRegistrations.
   */
  @Column({ name: 'allow_guest_registration', default: false })
  allow_guest_registration: boolean;

  // Deadline for clubs to upload the certificate template for this event.
  // Scheduler sends a notification to club leads when this is overdue.
  @Column({ type: 'timestamp', nullable: true })
  cert_deadline: Date | null;

  // Room booked for the event; `venue` holds its display name (or a
  // free-text place when no room from the college list fits).
  @Column({ type: 'uuid', nullable: true })
  venue_room_id: string | null;

  @ManyToOne(() => VenueRoom, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'venue_room_id' })
  venue_room: VenueRoom | null;

  @Column({ default: false })
  is_online: boolean;

  // Revealed to registrants shortly before the event starts.
  @Column({ type: 'varchar', length: 2000, nullable: true })
  meeting_link: string | null;

  @Column({ type: 'jsonb', default: [] })
  contacts: EventContact[];

  @Column({ type: 'varchar', length: 20, default: EventVisibility.PUBLIC })
  visibility: EventVisibility;

  /** Who can come: its own college, chosen colleges too, or everyone. */
  @Column({ type: 'varchar', length: 10, default: EventAudience.COLLEGE })
  audience: EventAudience;

  /** The fest this event is part of, if any. */
  @Column({ type: 'uuid', nullable: true })
  fest_id: string | null;

  @ManyToOne(() => Fest, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'fest_id' })
  fest: Fest | null;

  /** The extra colleges when audience is 'colleges'. */
  @Column({ type: 'uuid', array: true, default: () => "'{}'" })
  audience_college_ids: string[];

  @Column({ type: 'jsonb', default: [] })
  registration_form: FormQuestion[];

  // Organisers approve each registration before it is confirmed.
  @Column({ default: false })
  requires_approval: boolean;

  @CreateDateColumn()
  created_at: Date;

  @DeleteDateColumn()
  deleted_at: Date;
}
