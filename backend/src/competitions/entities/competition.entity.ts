import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/** One thing judges mark, out of `max`. */
export interface RubricCriterion {
  id: string;
  label: string;
  max: number;
}

/** An event run as a competition: what's judged and until when entries come in. */
@Entity('competitions')
export class Competition {
  @PrimaryColumn({ type: 'uuid' })
  event_id: string;

  @Column({ type: 'jsonb', default: [] })
  rubric: RubricCriterion[];

  /** Entries can be made or changed until then; open until the event ends if unset. */
  @Column({ type: 'timestamp', nullable: true })
  submissions_close_at: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  results_published_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}
