import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

/**
 * S.10 — Password history
 *
 * Stores the last N bcrypt password hashes per user so that resetPassword()
 * and any future change-password endpoint can prevent reuse of recent passwords.
 *
 * Retention: only the most recent PASSWORD_HISTORY_LIMIT rows are kept per user.
 * Older rows are pruned by auth.service.ts after each password change.
 *
 * This table stores hashes only — never plaintext passwords.
 */
@Entity('password_history')
export class PasswordHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  user_id: string;

  /**
   * bcrypt hash of the historical password.
   * Used to check against candidate new passwords via bcrypt.compare().
   */
  @Column({ type: 'varchar', length: 255 })
  password_hash: string;

  @CreateDateColumn()
  created_at: Date;
}
