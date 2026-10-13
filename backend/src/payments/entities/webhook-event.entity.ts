import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Unique,
} from 'typeorm';

// Stores processed webhook event IDs to prevent double-processing.
// Razorpay retries failed webhooks — this ensures idempotency.
@Entity('webhook_events')
export class WebhookEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  razorpay_event_id: string;

  @Column()
  event_type: string;

  @CreateDateColumn()
  processed_at: Date;
}
