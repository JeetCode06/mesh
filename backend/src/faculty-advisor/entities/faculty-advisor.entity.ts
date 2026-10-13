import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('faculty_advisors')
@Unique(['user_id', 'department', 'batch_year'])
export class FacultyAdvisor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  user_id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column()
  department: string;

  @Column({ type: 'int' })
  batch_year: number;

  @CreateDateColumn()
  created_at: Date;
}
