import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { CollegeDomain } from './college-domain.entity';
import type { CollegeSettings } from '../college-settings';

/**
 * A college on this Mesh. Students join it by signing in with an email on one
 * of its domains; a student whose college isn't here yet can add it.
 */
@Entity('colleges')
export class College {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** In URLs: /c/<slug>. */
  @Column({ type: 'varchar', length: 40, unique: true })
  slug: string;

  @Column()
  name: string;

  @Column({ type: 'varchar', length: 40 })
  short_name: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  state: string | null;

  /** Older free-text place, kept for colleges set up from config. */
  @Column({ nullable: true, type: 'varchar' })
  location: string | null;

  @Column({ type: 'varchar', length: 64, default: 'Asia/Kolkata' })
  timezone: string;

  /** Confirmed by an operator. Unverified colleges work fully; they're labelled. */
  @Column({ default: false })
  is_verified: boolean;

  /** The first domain, kept for older code; college_domains is the list. */
  @Column({ nullable: false })
  domain_suffix: string;

  @OneToMany(() => CollegeDomain, (d) => d.college)
  domains: CollegeDomain[];

  @Column({ nullable: true, type: 'varchar' })
  logo_url: string | null;

  @Column({ nullable: true, type: 'varchar', length: 7 })
  primary_color: string | null;

  @Column({ nullable: true, type: 'varchar', length: 100 })
  email_from_name: string | null;

  /**
   * A regex with named groups (programme, batch_year, department) applied to
   * a student's email to fill in their details. Null: no parsing.
   */
  @Column({ nullable: true, type: 'text' })
  roll_number_pattern: string | null;

  /** Departments, programmes, starter paperwork kits, activity points. */
  @Column({ type: 'jsonb', default: {} })
  settings: CollegeSettings;

  /** The student who added the college, if one did. */
  @Column({ type: 'uuid', nullable: true })
  created_by: string | null;

  @OneToMany(() => User, (user) => user.college)
  students: User[];

  @CreateDateColumn()
  created_at: Date;
}
