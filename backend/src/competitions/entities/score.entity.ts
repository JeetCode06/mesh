import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** One judge's marks for one entry. */
@Entity('scores')
export class Score {
  @PrimaryColumn({ type: 'uuid' })
  judge_id: string;

  @PrimaryColumn({ type: 'uuid' })
  submission_id: string;

  /** Marks by rubric criterion id. */
  @Column({ type: 'jsonb', default: {} })
  marks: Record<string, number>;

  @Column({ type: 'numeric', precision: 8, scale: 2, default: 0 })
  total: string;

  @Column({ type: 'text', nullable: true })
  comment: string | null;

  @UpdateDateColumn()
  updated_at: Date;
}
