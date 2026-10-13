import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('totp_secrets')
export class TotpSecret {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 64, nullable: true })
  secret: string;

  @Column({
    name: 'secret_encrypted',
    type: 'varchar',
    length: 256,
    nullable: true,
  })
  secretEncrypted: string;

  @Column({ name: 'is_enabled', default: false })
  isEnabled: boolean;

  /** bcrypt hashes of remaining backup codes — consumed one at a time */
  @Column({ name: 'backup_codes', type: 'jsonb', default: () => "'[]'" })
  backupCodes: string[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
