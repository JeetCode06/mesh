import {
  Column,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Buildings and rooms come from the college config. */
@Entity('venue_buildings')
export class VenueBuilding {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 100, unique: true })
  name!: string;

  @OneToMany(() => VenueRoom, (r) => r.building)
  rooms!: VenueRoom[];

  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}

@Entity('venue_rooms')
export class VenueRoom {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  building_id!: string;

  @ManyToOne(() => VenueBuilding, (b) => b.rooms, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'building_id' })
  building!: VenueBuilding;

  @Column({ length: 100 })
  name!: string;

  @Column({ type: 'int', nullable: true })
  capacity!: number | null;

  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}

/** "Room, Building" as shown on tickets and emails. */
export const roomLabel = (room: VenueRoom) =>
  room.building ? `${room.name}, ${room.building.name}` : room.name;
