import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Club } from './club.entity';

@Unique(['club_id', 'user_id'])
@Entity('club_follows')
export class ClubFollow {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  club_id: string;

  @Column()
  user_id: string;

  @CreateDateColumn()
  created_at: Date;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;
}
