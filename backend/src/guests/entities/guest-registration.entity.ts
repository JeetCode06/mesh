import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { GuestRegistrationStatus } from '../../common/enums/guest-registration-status.enum';

@Unique(['event_id', 'email'])
@Entity('guest_registrations')
export class GuestRegistration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  event_id: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event: Event;

  @Column()
  name: string;

  @Column()
  email: string;

  @Column()
  institution: string;

  @Column()
  mobile: string;

  @Column({ unique: true })
  qr_code_hash: string;

  // Email verification token and timestamp for ownership verification
  @Column({ type: 'varchar', length: 255, nullable: true })
  verification_token: string | null;

  @Column({ type: 'timestamp', nullable: true })
  email_verified_at: Date | null;

  @Column({
    type: 'enum',
    enum: GuestRegistrationStatus,
    default: GuestRegistrationStatus.CONFIRMED,
  })
  status: GuestRegistrationStatus;

  @Column({ type: 'timestamp', nullable: true })
  checked_in_at: Date | null;

  @CreateDateColumn()
  created_at: Date;
}
