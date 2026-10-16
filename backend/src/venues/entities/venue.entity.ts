import {
  Column,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

/** A college's buildings and rooms, from its config or added in the app. */
@Entity('venue_buildings')
@Unique('UQ_venue_buildings_college_name', ['college_id', 'name'])
export class VenueBuilding {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  college_id!: string | null;

  @Column({ length: 100 })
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
