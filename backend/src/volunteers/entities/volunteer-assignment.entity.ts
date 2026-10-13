import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Unique,
} from 'typeorm';
import { VolunteerStation } from './volunteer-station.entity';
import { User } from '../../users/entities/user.entity';

@Entity('volunteer_assignments')
@Unique(['station_id', 'user_id'])
export class VolunteerAssignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  station_id: string;

  @Column({ type: 'uuid' })
  user_id: string;

  // was { type: 'uuid' } with a non-nullable column.
  // Changed to nullable so the FK can be set to NULL when the assigner is deleted,
  // matching the SET NULL behaviour required on the DB constraint (see migration below).
  @Column({ type: 'uuid', nullable: true })
  assigned_by: string | null;

  @ManyToOne(() => VolunteerStation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'station_id' })
  station: VolunteerStation;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  // was onDelete: 'CASCADE' — if the admin who made the
  // assignment was deleted, all their assignments were cascade-deleted.
  // Changed to SET NULL so assignments survive admin account deletion,
  // preserving volunteer scheduling history.
  //
  // ⚠️ A migration is also required to change the FK constraint in the DB:
  //   ALTER TABLE "volunteer_assignments"
  //     DROP CONSTRAINT "FK_volunteer_assignments_assigned_by";
  //   ALTER TABLE "volunteer_assignments"
  //     ALTER COLUMN "assigned_by" DROP NOT NULL;
  //   ALTER TABLE "volunteer_assignments"
  //     ADD CONSTRAINT "FK_volunteer_assignments_assigned_by"
  //     FOREIGN KEY ("assigned_by") REFERENCES "users" ("id")
  //     ON DELETE SET NULL;
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'assigned_by' })
  assigner: User | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ default: false })
  confirmed: boolean;

  @CreateDateColumn()
  created_at: Date;
}
