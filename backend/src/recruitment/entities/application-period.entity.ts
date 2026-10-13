import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { Application } from './application.entity';

export enum ApplicationPeriodStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  RESULTS_ANNOUNCED = 'RESULTS_ANNOUNCED',
}

@Entity('application_periods')
export class ApplicationPeriod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  club_id: string;

  @ManyToOne(() => Club, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /**
   * Array of field definition objects, e.g.:
   * [{ name: "Why do you want to join?", type: "text", required: true }]
   * Same schema as custom event registration form fields.
   */
  @Column({ type: 'jsonb', default: [] })
  application_form: object[];

  @Column({ type: 'timestamp' })
  opens_at: Date;

  @Column({ type: 'timestamp' })
  closes_at: Date;

  /** Null means unlimited applicants. */
  @Column({ type: 'integer', nullable: true })
  max_applicants: number | null;

  @Column({
    type: 'enum',
    enum: ApplicationPeriodStatus,
    default: ApplicationPeriodStatus.OPEN,
  })
  status: ApplicationPeriodStatus;

  @OneToMany(() => Application, (a) => a.period)
  applications: Application[];

  @CreateDateColumn()
  created_at: Date;
}
