import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type MatchStatus = 'scheduled' | 'live' | 'finished';

/**
 * One game. Knockout matches sit in a bracket by round and position: the
 * winner of round r, position p plays on in round r + 1, position p / 2.
 */
@Entity('matches')
export class Match {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  @Column({ type: 'int' })
  round: number;

  @Column({ type: 'int' })
  position: number;

  /** Empty until an earlier knockout match decides who plays. */
  @Column({ type: 'uuid', nullable: true })
  home_id: string | null;

  /** Empty for a bye. */
  @Column({ type: 'uuid', nullable: true })
  away_id: string | null;

  @Column({ type: 'int', nullable: true })
  home_score: number | null;

  @Column({ type: 'int', nullable: true })
  away_score: number | null;

  @Column({ type: 'varchar', length: 10, default: 'scheduled' })
  status: MatchStatus;

  @Column({ type: 'uuid', nullable: true })
  winner_id: string | null;

  @Column({ type: 'timestamp', nullable: true })
  starts_at: Date | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  venue: string | null;

  @UpdateDateColumn()
  updated_at: Date;
}
