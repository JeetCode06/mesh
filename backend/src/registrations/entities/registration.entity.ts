import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  CreateDateColumn,
  Unique,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Event } from '../../events/entities/event.entity';
import { RegistrationStatus } from '../../common/enums/registration-status.enum';
import type { FormAnswers, FormQuestion } from '../../common/forms/form';

@Entity('registrations')
@Unique(['user', 'event'])
export class Registration {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User, (user) => user.registrations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column()
  user_id!: string;

  @ManyToOne(() => Event, (event) => event.registrations, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'event_id' })
  event!: Event;

  @Column()
  event_id!: string;

  // typed as RegistrationStatus enum instead of plain string
  @Column({ type: 'varchar', default: RegistrationStatus.PENDING })
  status!: RegistrationStatus;

  @Column({ nullable: true })
  qr_code_hash!: string;

  // random salt to make QR hash non-deterministic
  @Column({ nullable: true, unique: true })
  qr_salt?: string;

  @Column({ nullable: true })
  razorpay_order_id!: string;

  @Column({ type: 'uuid', nullable: true })
  team_id!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  checked_in_at!: Date;

  @Column({ default: 'FREE' })
  payment_method!: string; // FREE, RAZORPAY, or UPI (paid to the club directly)

  /** Short code payers put in the UPI note so the treasurer can match it. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  payment_ref!: string | null;

  /** The UPI transaction reference (UTR) the payer reports. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  payment_utr!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  utr_submitted_at!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  payment_confirmed_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  payment_confirmed_by!: string | null;

  /** Why a treasurer could not find the payment, shown to the payer. */
  @Column({ type: 'text', nullable: true })
  payment_note!: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  price_at_registration?: number; // Price locked at registration time

  // Answers to the event's registration form, and the questions as they
  // were when answered.
  @Column({ type: 'jsonb', nullable: true })
  answers!: FormAnswers | null;

  @Column({ type: 'jsonb', nullable: true })
  form_snapshot!: FormQuestion[] | null;

  // When an organiser approved or rejected the registration.
  @Column({ type: 'timestamp', nullable: true })
  reviewed_at!: Date | null;

  @CreateDateColumn()
  registered_at!: Date;
}
