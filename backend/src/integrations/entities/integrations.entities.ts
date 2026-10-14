import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** What a club API key may read beyond the open public endpoints. */
export const API_SCOPES = [
  'events:read',
  'registrations:read',
  'members:read',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** Things a club can be told about by webhook. */
export const WEBHOOK_EVENTS = [
  'event.published',
  'registration.created',
  'recruitment.application',
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number] | 'ping';

/** Only a hash is kept; the key itself is shown once, when it's made. */
@Entity('club_api_keys')
export class ClubApiKey {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  club_id!: string;

  @Column({ length: 80 })
  name!: string;

  /** The first characters of the key, to find it and to show it. */
  @Column({ length: 16 })
  prefix!: string;

  @Column({ length: 64 })
  key_hash!: string;

  @Column({ type: 'text', array: true, default: '{}' })
  scopes!: ApiScope[];

  @Column({ type: 'uuid', nullable: true })
  created_by!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @Column({ type: 'timestamp', nullable: true })
  last_used_at!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  revoked_at!: Date | null;
}

@Entity('club_webhooks')
export class ClubWebhook {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  club_id!: string;

  @Column({ length: 500 })
  url!: string;

  @Column({ type: 'text', array: true, default: '{}' })
  events!: WebhookEventType[];

  /** Signs every delivery; the receiver checks the signature with it. */
  @Column({ length: 80, select: false })
  secret!: string;

  @Column({ default: true })
  active!: boolean;

  /** Deliveries that failed in a row; the hook pauses itself after too many. */
  @Column({ type: 'int', default: 0 })
  failures!: number;

  @Column({ type: 'int', nullable: true })
  last_status!: number | null;

  @Column({ type: 'timestamp', nullable: true })
  last_delivery_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  created_by!: string | null;

  @CreateDateColumn()
  created_at!: Date;
}

/** One attempt to deliver one event to one webhook. */
@Entity('webhook_deliveries')
export class WebhookDelivery {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @PrimaryColumn({ type: 'int' })
  attempt!: number;

  @Column({ type: 'uuid' })
  webhook_id!: string;

  @Column({ length: 40 })
  event!: string;

  @Column({ type: 'int', nullable: true })
  status_code!: number | null;

  @Column({ default: false })
  ok!: boolean;

  @Column({ type: 'varchar', length: 300, nullable: true })
  error!: string | null;

  @Column({ type: 'int', nullable: true })
  duration_ms!: number | null;

  @CreateDateColumn()
  created_at!: Date;
}
