import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Event } from './event.entity';
import { Club } from '../../clubs/entities/club.entity';

export type CohostStatus = 'invited' | 'accepted';

/** Another club running an event with its host. Accepted co-hosts' core teams are organisers. */
@Entity('event_cohosts')
@Unique(['event_id', 'club_id'])
export class EventCohost {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  event_id!: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event!: Event;

  @Column({ type: 'uuid' })
  club_id!: string;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club!: Club;

  @Column({ type: 'varchar', length: 10, default: 'invited' })
  status!: CohostStatus;

  @Column({ type: 'uuid', nullable: true })
  invited_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  responded_at!: Date | null;

  @CreateDateColumn()
  created_at!: Date;
}
