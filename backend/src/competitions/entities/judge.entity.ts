import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Someone who scores entries. They judge through a private link, so judges
 * from outside college (industry, faculty) need no Mesh account.
 */
@Entity('judges')
export class Judge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  /** SHA-256 of the link's secret; the secret itself is only in the email. */
  @Column({ type: 'varchar', length: 64, select: false })
  token_hash: string;

  @Column({ type: 'uuid', nullable: true })
  invited_by: string | null;

  @CreateDateColumn()
  created_at: Date;
}
