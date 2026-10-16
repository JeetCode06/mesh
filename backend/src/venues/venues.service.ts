import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { VenueBuilding, VenueRoom } from './entities/venue.entity';
import { Event, EventStatus } from '../events/entities/event.entity';

export interface Clash {
  id: string;
  title: string;
  status: EventStatus;
  start_time: Date;
  end_time: Date;
  club_name: string | null;
}

@Injectable()
export class VenuesService {
  constructor(
    @InjectRepository(VenueBuilding)
    private readonly buildings: Repository<VenueBuilding>,
    @InjectRepository(VenueRoom)
    private readonly rooms: Repository<VenueRoom>,
    @InjectRepository(Event)
    private readonly events: Repository<Event>,
  ) {}

  /** A college's buildings with their rooms, alphabetically. */
  async list(collegeId: string | null): Promise<VenueBuilding[]> {
    if (!collegeId) return [];
    const buildings = await this.buildings.find({
      where: { college_id: collegeId },
      relations: ['rooms'],
      order: { name: 'ASC' },
    });
    for (const b of buildings) {
      b.rooms.sort((x, y) => x.name.localeCompare(y.name));
    }
    return buildings;
  }

  /**
   * Adds a room (and its building, if new) at a college. Organisers there
   * keep the list current; a college added by students starts with none.
   */
  async addRoom(
    collegeId: string,
    userId: string,
    dto: { building: string; name: string; capacity?: number },
  ): Promise<VenueRoom> {
    await this.assertOrganiserAt(collegeId, userId);
    const buildingName = dto.building.trim();
    const roomName = dto.name.trim();
    let building = await this.buildings.findOne({
      where: { college_id: collegeId, name: buildingName },
      withDeleted: true,
    });
    if (!building) {
      building = await this.buildings.save(
        this.buildings.create({ college_id: collegeId, name: buildingName }),
      );
    } else if (building.deleted_at) {
      await this.buildings.restore(building.id);
    }
    const existing = await this.rooms.findOne({
      where: { building_id: building.id, name: roomName },
    });
    if (existing) {
      throw new ConflictException(`${buildingName} already has ${roomName}.`);
    }
    const room = await this.rooms.save(
      this.rooms.create({
        building_id: building.id,
        name: roomName,
        capacity: dto.capacity ?? null,
      }),
    );
    return this.findRoom(room.id);
  }

  /** Operators remove rooms added by mistake; events keep their history. */
  async removeRoom(id: string): Promise<void> {
    await this.findRoom(id);
    await this.rooms.softDelete(id);
  }

  /** Leads and core team of any club at the college. */
  private async assertOrganiserAt(collegeId: string, userId: string) {
    const rows: unknown[] = await this.rooms.query(
      `SELECT 1 FROM club_memberships m JOIN clubs c ON c.id = m.club_id
        WHERE m.user_id = $1 AND c.college_id = $2 AND m.deleted_at IS NULL
          AND m.role IN ('lead', 'core') LIMIT 1`,
      [userId, collegeId],
    );
    if (rows.length === 0) {
      throw new ForbiddenException(
        "Rooms are added by the leads and core teams of your college's clubs.",
      );
    }
  }

  async findRoom(id: string): Promise<VenueRoom> {
    const room = await this.rooms.findOne({
      where: { id },
      relations: ['building'],
    });
    if (!room) throw new NotFoundException('Room not found');
    return room;
  }

  /**
   * Events that hold the room at an overlapping time. Drafts hold rooms too,
   * so two clubs planning the same slot find out early.
   */
  async clashes(
    roomId: string,
    start: Date,
    end: Date,
    ignoreEventId?: string,
  ): Promise<Clash[]> {
    const qb = this.events
      .createQueryBuilder('e')
      .leftJoin('e.club', 'club')
      .select([
        'e.id',
        'e.title',
        'e.status',
        'e.start_time',
        'e.end_time',
        'club.name',
      ])
      .where('e.venue_room_id = :roomId', { roomId })
      .andWhere('e.status IN (:...statuses)', {
        statuses: [EventStatus.DRAFT, EventStatus.PUBLISHED],
      })
      .andWhere('e.start_time < :end AND e.end_time > :start', { start, end })
      .orderBy('e.start_time', 'ASC');
    if (ignoreEventId) qb.andWhere({ id: Not(ignoreEventId) });
    const found = await qb.getMany();
    return found.map((e) => ({
      id: e.id,
      title: e.title,
      status: e.status,
      start_time: e.start_time,
      end_time: e.end_time,
      club_name: e.club?.name ?? null,
    }));
  }
}
