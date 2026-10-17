import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Something a club's people won or did: a competition placing today, shown
 * on club and college pages. `user_ids` are the people it belongs to.
 */
@Entity('achievements')
export class Achievement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  event_id: string | null;

  /** The club that awarded it (the event's host). */
  @Column({ type: 'uuid' })
  club_id: string;

  @Column({ type: 'varchar', length: 100 })
  title: string;

  @Column({ type: 'int', nullable: true })
  rank: number | null;

  @Column({ type: 'uuid', nullable: true })
  submission_id: string | null;

  @Column({ type: 'uuid', nullable: true })
  team_id: string | null;

  @Column({ type: 'uuid', array: true, default: () => "'{}'" })
  user_ids: string[];

  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  awarded_on: string;

  @CreateDateColumn()
  created_at: Date;
}
