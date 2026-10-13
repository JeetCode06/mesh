import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Unique,
} from 'typeorm';

@Entity('user_interest_categories')
@Unique(['user_id', 'category_id'])
export class UserInterestCategory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  user_id: string;

  @Column()
  category_id: string;

  @CreateDateColumn()
  created_at: Date;
}
