import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { Club } from './club.entity';
import { User } from '../../users/entities/user.entity';
import { DeleteDateColumn } from 'typeorm';
export enum MembershipRole {
  MEMBER = 'member',
  VOLUNTEER = 'volunteer', // can scan QR codes at the door
  LEAD = 'lead',
  ADMIN = 'admin',
}

// Roles that are allowed to scan QR codes at an event door
export const SCANNER_ROLES: MembershipRole[] = [
  MembershipRole.VOLUNTEER,
  MembershipRole.LEAD,
  MembershipRole.ADMIN,
];

@Entity('club_memberships')
@Unique(['club_id', 'user_id'])
export class ClubMembership {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  club_id: string;

  @Column()
  user_id: string;

  @ManyToOne(() => Club, (club) => club.memberships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @ManyToOne(() => User, (user) => user.memberships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({
    type: 'enum',
    enum: MembershipRole,
    default: MembershipRole.MEMBER,
  })
  role: MembershipRole;

  @CreateDateColumn()
  joined_at: Date;

  @DeleteDateColumn({ nullable: true })
  deleted_at: Date | null;
}
