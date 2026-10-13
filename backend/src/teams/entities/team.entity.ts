import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';
import { TeamMember } from './team-member.entity';

@Entity('teams')
export class Team {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  event_id: string;

  @Column()
  created_by: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event: Event;

  // FIX: relation named 'captain' — teams.service.ts was loading 'team.created_by_user' (wrong)
  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by' })
  captain: User;

  @OneToMany(() => TeamMember, (m) => m.team, { cascade: true })
  members: TeamMember[];

  @CreateDateColumn()
  created_at: Date;
}
