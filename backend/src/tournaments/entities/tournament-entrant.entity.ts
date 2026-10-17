import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** A team (or a person playing alone) in a tournament, as at the draw. */
@Entity('tournament_entrants')
export class TournamentEntrant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  @Column({ type: 'uuid', nullable: true })
  team_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  user_id: string | null;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  /** Order in the draw, from 1. */
  @Column({ type: 'int' })
  seed: number;
}
