import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
  DeleteDateColumn,
  Unique,
} from 'typeorm';
import { College } from '../../colleges/entities/college.entity';
import { ClubMembership } from './club-membership.entity';
import { Event } from '../../events/entities/event.entity';
import type { ClubSettings } from '../club-settings';
import type { PageBlock } from '../../showcase/club-page';

// was global unique on name — two colleges couldn't both have "Tech Club".
// Now unique per college. Requires migration to drop old constraint and add new composite.
@Entity('clubs')
@Unique(['name', 'college_id'])
export class Club {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  name!: string;

  @Column({ nullable: true })
  description!: string;

  @Column({ nullable: true })
  logo_url!: string;

  @ManyToOne(() => College, { nullable: false })
  @JoinColumn({ name: 'college_id' })
  college!: College;

  @Column()
  college_id!: string;

  // Set by an instance operator once the club is known to be genuine.
  @Column({ default: false })
  is_verified!: boolean;

  @Column({ type: 'jsonb', default: {} })
  settings!: ClubSettings;

  /** The club's page, as blocks it arranged; null shows the default page. */
  @Column({ type: 'jsonb', nullable: true })
  page!: PageBlock[] | null;

  @OneToMany(() => ClubMembership, (m) => m.club)
  memberships!: ClubMembership[];

  @OneToMany(() => Event, (e) => e.club)
  events!: Event[];

  @CreateDateColumn()
  created_at!: Date;

  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}
