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
/**
 * Roles within a club. Leads run the club; the core team helps run it
 * (posts to the feed, confirms membership, manages certificates); volunteers
 * work events, including checking people in at the door.
 */
export enum MembershipRole {
  MEMBER = 'member',
  VOLUNTEER = 'volunteer',
  CORE = 'core',
  LEAD = 'lead',
}

// Roles that are allowed to scan QR codes at an event door
export const SCANNER_ROLES: MembershipRole[] = [
  MembershipRole.VOLUNTEER,
  MembershipRole.CORE,
  MembershipRole.LEAD,
];

/** Roles that help run the club day to day. */
export const CORE_ROLES: MembershipRole[] = [
  MembershipRole.CORE,
  MembershipRole.LEAD,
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

  // Free-text title shown on the roster, e.g. Treasurer or Design Head.
  @Column({ type: 'varchar', length: 60, nullable: true })
  position: string | null;

  /** May confirm payments and keep the club's books. Leads always can. */
  @Column({ default: false })
  can_manage_funds: boolean;

  @CreateDateColumn()
  joined_at: Date;

  @DeleteDateColumn({ nullable: true })
  deleted_at: Date | null;
}
