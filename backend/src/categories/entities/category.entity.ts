import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  DeleteDateColumn,
  Unique,
} from 'typeorm';
import { College } from '../../colleges/entities/college.entity';

/**
 * Kinds of event (Technical, Cultural, Sports, ...), shared by every college
 * so events can be found by kind across colleges. college_id is unused and
 * always null; names are unique among shared categories.
 */
@Entity('categories')
@Unique(['name', 'college_id'])
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  @ManyToOne(() => College, { nullable: true })
  @JoinColumn({ name: 'college_id' })
  college!: College;

  @Column({ type: 'uuid', nullable: true })
  college_id!: string | null;

  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}
