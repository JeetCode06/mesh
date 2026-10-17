import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { FestClub } from './fest-club.entity';

export enum FestStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

/**
 * A run of events under one name: a techfest, a cultural fest, a sports
 * meet. One club hosts; partner clubs from any college add their events.
 */
@Entity('fests')
export class Fest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  college_id: string;

  @Column({ type: 'uuid' })
  host_club_id: string;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'host_club_id' })
  host_club: Club;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  tagline: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** yyyy-mm-dd, the first day. */
  @Column({ type: 'date' })
  starts_on: string;

  /** yyyy-mm-dd, the last day. */
  @Column({ type: 'date' })
  ends_on: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  banner_url: string | null;

  @Column({ type: 'varchar', length: 10, default: FestStatus.DRAFT })
  status: FestStatus;

  @OneToMany(() => FestClub, (c) => c.fest)
  clubs: FestClub[];

  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @CreateDateColumn()
  created_at: Date;
}
