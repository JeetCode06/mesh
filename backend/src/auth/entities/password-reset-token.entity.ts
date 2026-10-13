import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('password_reset_tokens')
export class PasswordResetToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  /**
   * Stores the raw (unhashed) 64-hex-char token.
   * We intentionally do NOT hash this at-rest because:
   *  - reset tokens are single-use and expire in 15 min
   *  - lookup is by token value, hashing would require full-table scan or
   *    storing both a lookup key and a hash
   * If your threat model requires hashing, index on a truncated prefix and
   * compare the full hash on the matched row.
   */
  @Column({ type: 'varchar', length: 64 })
  token: string;

  @Column({ type: 'timestamptz' })
  expires_at: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
