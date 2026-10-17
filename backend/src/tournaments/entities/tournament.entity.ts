import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export type TournamentFormat = 'knockout' | 'league';

/** A sports tournament run on an event: a knockout bracket or a league. */
@Entity('tournaments')
export class Tournament {
  @PrimaryColumn('uuid')
  event_id: string;

  @Column({ type: 'varchar', length: 10 })
  format: TournamentFormat;

  /** e.g. "Football", "Chess", "Badminton doubles". */
  @Column({ type: 'varchar', length: 40, nullable: true })
  sport: string | null;

  /** League points for a win, a draw and a loss. */
  @Column({ type: 'int', default: 3 })
  points_win: number;

  @Column({ type: 'int', default: 1 })
  points_draw: number;

  @Column({ type: 'int', default: 0 })
  points_loss: number;

  /** When the fixtures were made; null until then. */
  @Column({ type: 'timestamp', nullable: true })
  drawn_at: Date | null;

  /** When the winners were declared. */
  @Column({ type: 'timestamp', nullable: true })
  finished_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}
