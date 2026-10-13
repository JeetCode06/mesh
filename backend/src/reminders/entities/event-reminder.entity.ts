import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { Registration } from '../../registrations/entities/registration.entity';

export enum ReminderType {
  ONE_HOUR = '1_HOUR',
  ONE_DAY = '1_DAY',
}

@Entity('event_reminders')
@Unique(['registrationId', 'type']) // one reminder per type per registration
export class EventReminder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_id' })
  eventId: string;

  @ManyToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event: Event;

  @Column({ name: 'registration_id' })
  registrationId: string;

  @ManyToOne(() => Registration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'registration_id' })
  registration: Registration;

  @Column({ type: 'enum', enum: ReminderType })
  type: ReminderType;

  @Column({ name: 'remind_at', type: 'timestamp' })
  remindAt: Date;

  // NULL until ReminderProcessor marks the job as sent.
  // Idempotency check: if sent_at is set, skip re-sending on BullMQ retry.
  @Column({ name: 'sent_at', type: 'timestamp', nullable: true })
  sentAt: Date | null;

  // BullMQ job ID — used to remove the pending job when a registration is
  // cancelled. Stored explicitly for auditability.
  // Explicit type: 'varchar' to avoid DataTypeNotSupportedError on string | null.
  @Column({
    name: 'bullmq_job_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  bullmqJobId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
