import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('colleges')
export class College {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  name: string;

  // NOT NULL in the database (enforced by migration).
  // TypeORM metadata was wrong — corrected to nullable: false.
  // Stored WITHOUT @ prefix (e.g. 'nitc.ac.in' not '@nitc.ac.in').
  @Column({ nullable: false })
  domain_suffix: string;

  @Column({ nullable: true, type: 'varchar' })
  logo_url: string | null;

  @Column({ nullable: true, type: 'varchar' })
  location: string | null;

  // primary_color and email_from_name exist in DB since migration
  // 1773900000005 but were never declared in the entity. TypeORM was silently
  // ignoring them. Added here so they are readable/writable via the ORM.
  @Column({ nullable: true, type: 'varchar', length: 7 })
  primary_color: string | null;

  @Column({ nullable: true, type: 'varchar', length: 100 })
  email_from_name: string | null;

  // JS regex string (without /.../ delimiters) with named groups:
  //   ?<programme>  — single char programme code (B/M/P)
  //   ?<batch_year> — 2-digit batch year (e.g. "22" -> 2022)
  //   ?<department> — 2-3 char dept code (e.g. "cs" -> "CS")
  // Applied to the full email address on signup to auto-fill cohort fields.
  // Example (NITC): ^[a-z]+_(?<programme>[bmp])(?<batch_year>\d{2})(?<department>[a-z]{2,3})@
  // Null = no auto-parsing for this college.
  @Column({ nullable: true, type: 'text' })
  roll_number_pattern: string | null;

  @OneToMany(() => User, (user) => user.college)
  students: User[];

  @CreateDateColumn()
  created_at: Date;
}
