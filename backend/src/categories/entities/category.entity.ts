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

// was global unique on name — two colleges couldn't both have "Technical".
// Now unique per college. Requires migration to drop old constraint and add new composite.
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

  @Column({ nullable: true })
  college_id!: string;

  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}
