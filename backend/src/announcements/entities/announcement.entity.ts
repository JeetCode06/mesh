import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  DeleteDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { User } from '../../users/entities/user.entity';
import { College } from '../../colleges/entities/college.entity';

@Entity('announcements')
export class Announcement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ nullable: true, type: 'text' })
  body: string;

  @ManyToOne(() => Club, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @Column({ nullable: true })
  club_id: string;

  @ManyToOne(() => College, { nullable: true })
  @JoinColumn({ name: 'college_id' })
  college: College;

  @Column({ nullable: true })
  college_id: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'posted_by' })
  author: User;

  @Column({ nullable: true })
  posted_by: string;

  @CreateDateColumn()
  created_at: Date;

  // Added by migration 1773900000011-AddSoftDeleteColumns.
  // TypeORM automatically appends WHERE deleted_at IS NULL to all queries.
  // Use repository.softDelete(id) in AnnouncementsService.
  @DeleteDateColumn({ nullable: true })
  deleted_at: Date | null;
}
