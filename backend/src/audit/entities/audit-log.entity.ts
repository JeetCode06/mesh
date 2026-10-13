import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Who performed the action — null for system-triggered events (e.g. webhook)
  @Column({ type: 'uuid', nullable: true })
  actor_id: string | null;

  @Column({ type: 'varchar', nullable: true })
  actor_role: string | null;

  // e.g. 'student.verified', 'payment.confirmed', 'payment.refunded', 'role.assigned'
  @Column({ type: 'varchar' })
  action: string;

  // e.g. 'User', 'Registration', 'Transaction'
  @Column({ type: 'varchar' })
  entity_type: string;

  @Column({ type: 'uuid', nullable: true })
  entity_id: string | null;

  @Column({ type: 'jsonb', nullable: true })
  before_json: Record<string, any> | null;

  @Column({ type: 'jsonb', nullable: true })
  after_json: Record<string, any> | null;

  // Client IP from request — null for async/system events
  @Column({ type: 'varchar', nullable: true })
  ip_address: string | null;

  @CreateDateColumn()
  created_at: Date;
}
