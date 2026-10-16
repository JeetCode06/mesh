import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { College } from './college.entity';

/** An email domain and the college it belongs to; each domain has one. */
@Entity('college_domains')
export class CollegeDomain {
  /** Lower case, without "@", e.g. "nitc.ac.in". */
  @PrimaryColumn({ type: 'varchar', length: 253 })
  domain!: string;

  @Column({ type: 'uuid' })
  college_id!: string;

  @ManyToOne(() => College, (c) => c.domains, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'college_id' })
  college!: College;
}
