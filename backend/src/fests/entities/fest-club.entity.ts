import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Club } from '../../clubs/entities/club.entity';
import { Fest } from './fest.entity';

/** A partner club in a fest: invited by the host, then accepted. */
@Entity('fest_clubs')
export class FestClub {
  @PrimaryColumn({ type: 'uuid' })
  fest_id: string;

  @PrimaryColumn({ type: 'uuid' })
  club_id: string;

  @ManyToOne(() => Fest, (f) => f.clubs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fest_id' })
  fest: Fest;

  @ManyToOne(() => Club, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'club_id' })
  club: Club;

  @Column({ type: 'varchar', length: 10, default: 'invited' })
  status: 'invited' | 'accepted';

  @Column({ type: 'uuid', nullable: true })
  invited_by: string | null;

  @CreateDateColumn()
  created_at: Date;
}
