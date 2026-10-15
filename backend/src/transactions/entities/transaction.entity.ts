import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Registration } from '../../registrations/entities/registration.entity';

@Entity('transactions')
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  user_id: string;

  @Column({ type: 'uuid', nullable: true })
  registration_id: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  /** Razorpay payment id; unique, so a payment is recorded once. */
  @Column({ nullable: true, unique: true })
  gateway_txn_id: string;

  // track Razorpay refund ID to prevent duplicate refunds
  @Column({ nullable: true, unique: true })
  razorpay_refund_id?: string;

  // FIX: default was 'success' — transactions start as 'pending' and are
  // updated to 'success' only after webhook confirms payment.captured.
  // The old default masked payment failures completely.
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: string; // pending | success | failed | refunded

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Registration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'registration_id' })
  registration: Registration;

  @CreateDateColumn()
  created_at: Date;
}
