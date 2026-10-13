import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { Team } from './team.entity';
import { User } from '../../users/entities/user.entity';

// status is now a proper enum instead of plain string
export enum TeamMemberStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
}

@Entity('team_members')
export class TeamMember {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  team_id!: string;

  @Column()
  user_id!: string;

  @ManyToOne(() => Team, (team) => team.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id' })
  team!: Team;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  // typed enum column (stored as varchar in DB — no migration needed,
  // existing 'PENDING'/'ACCEPTED'/'REJECTED' strings match the enum values)
  @Column({ type: 'varchar', default: TeamMemberStatus.PENDING })
  status!: TeamMemberStatus;

  @CreateDateColumn()
  joined_at!: Date;
}
