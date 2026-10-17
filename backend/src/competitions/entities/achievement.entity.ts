import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Something people won or did: a competition placing on Mesh, or one a club
 * adds by hand (a national hackathon, a cultural trophy). `user_ids` are the
 * people it belongs to; `club_id` is the club whose page shows it.
 */
@Entity('achievements')
export class Achievement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  event_id: string | null;

  /** The club credited with it, shown on its page. */
  @Column({ type: 'uuid', nullable: true })
  club_id: string | null;

  /** The club that awarded it, for competitions run on Mesh. */
  @Column({ type: 'uuid', nullable: true })
  awarded_by_club_id: string | null;

  @Column({ type: 'varchar', length: 100 })
  title: string;

  /** Where it was won, when that wasn't an event on Mesh. */
  @Column({ type: 'varchar', length: 150, nullable: true })
  event_name: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** A link to a news story, certificate or results page, or an uploaded image. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  proof_url: string | null;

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

  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @CreateDateColumn()
  created_at: Date;
}
