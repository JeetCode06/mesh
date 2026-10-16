import { Injectable, NotFoundException } from '@nestjs/common';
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
