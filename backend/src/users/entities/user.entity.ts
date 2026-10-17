import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToMany,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { Registration } from '../../registrations/entities/registration.entity';
import { ClubMembership } from '../../clubs/entities/club-membership.entity';
import { College } from '../../colleges/entities/college.entity';

/**
 * Account type. Mesh has no administrator roles: authority comes from club
 * membership roles, and instance operators are configured separately.
 */
export enum UserRole {
  STUDENT = 'STUDENT',
  GUEST = 'GUEST',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  email: string;

  // Shown to connections only, and only when show_phone is on.
  @Column({ type: 'varchar', length: 20, nullable: true, select: false })
  phone: string | null;

  @Column({ default: false })
  show_phone: boolean;

  // Null for accounts created with Google sign-in.
  @Column({ type: 'varchar', nullable: true, select: false })
  @Exclude()
  password: string | null;

  @Column({ type: 'varchar', nullable: true, select: false })
  refreshTokenHash: string | null;

  @Column({ nullable: true })
  college_id: string;

  /**
   * The college a password sign-up described because Mesh didn't know it
   * yet; created when the email is verified. Never sent to clients.
   */
  @Column({ type: 'jsonb', nullable: true, select: false })
  pending_college: {
    name: string;
    short_name: string;
    city: string;
    state: string;
  } | null;

  @Column({ nullable: true })
  avatar_url: string;

  // 4.1 — cohort fields for Faculty Advisor routing and cohort broadcasts
  @Column({ nullable: true, type: 'varchar' })
  department: string | null;

  @Column({ nullable: true, type: 'int' })
  batch_year: number | null;

  @Column({ nullable: true, type: 'varchar' })
  roll_number: string | null;

  // Programme code parsed from institutional email (e.g. B=BTech, M=MTech, P=PhD).
  // Null for colleges that don't embed programme in email / for non-students.
  @Column({ nullable: true, type: 'char', length: 1 })
  programme: string | null;

  @ManyToOne(() => College, (college) => college.students, { nullable: true })
  @JoinColumn({ name: 'college_id' })
  college: College;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.GUEST })
  role: UserRole;

  @Column({ default: false })
  is_verified: boolean;

  @Column({ default: false })
  onboarding_completed: boolean;

  // account lockout after repeated failed login attempts
  @Column({ type: 'int', default: 0 })
  failed_login_attempts: number;

  @Column({ type: 'timestamp', nullable: true })
  locked_until: Date | null;

  // token version for immediate session revocation.
  // Incremented by POST /admin/revoke-all-tokens/:userId.
  // Embedded in every JWT payload — JwtStrategy rejects tokens whose
  // tokenVersion < the current DB value, invalidating all previously
  // issued tokens without changing JWT_SECRET.
  @Column({ type: 'int', default: 0 })
  token_version: number;

  /** The terms and privacy policy version they agreed to (see legal/terms.ts). */
  @Column({ type: 'varchar', length: 20, nullable: true })
  terms_version: string | null;

  @Column({ type: 'timestamp', nullable: true })
  terms_accepted_at: Date | null;

  @OneToMany(() => Registration, (registration) => registration.user)
  registrations: Registration[];

  @OneToMany(() => ClubMembership, (membership) => membership.user)
  memberships: ClubMembership[];

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
