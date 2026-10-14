import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';

export type TemplateKind =
  | 'form'
  | 'paperwork_kit'
  | 'certificate'
  | 'event_format';
export const TEMPLATE_KINDS: TemplateKind[] = [
  'form',
  'paperwork_kit',
  'certificate',
  'event_format',
];

/** A copy of something a club made, published for every club to reuse. */
@Entity('library_templates')
export class LibraryTemplate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  kind!: TemplateKind;

  @Column({ type: 'uuid' })
  club_id!: string;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club!: Club;

  @Column({ length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description!: string | null;

  /** Shape depends on kind; see library-content.ts. */
  @Column({ type: 'jsonb' })
  content!: Record<string, unknown>;

  @Column({ type: 'uuid', nullable: true })
  created_by!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}

/** A club used a template; one row per club, however often. */
@Entity('library_uses')
export class LibraryUse {
  @PrimaryColumn({ type: 'uuid' })
  template_id!: string;

  @PrimaryColumn({ type: 'uuid' })
  club_id!: string;

  @Column({ type: 'uuid', nullable: true })
  used_by!: string | null;

  @Column({ type: 'timestamp', default: () => 'now()' })
  used_at!: Date;
}
