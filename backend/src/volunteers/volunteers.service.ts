import { isEventOrganiser, organiserClubIds } from '../events/event-organisers';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { VolunteerStation } from './entities/volunteer-station.entity';
import { VolunteerAssignment } from './entities/volunteer-assignment.entity';
import { CreateStationDto } from './dto/create-station.dto';
import { AssignVolunteerDto } from './dto/assign-volunteer.dto';
import { Event } from '../events/entities/event.entity';
import {
  ClubMembership,
  CORE_ROLES,
  SCANNER_ROLES,
} from '../clubs/entities/club-membership.entity';
import { assertModuleEnabled, ClubModule } from '../clubs/club-settings';
import { InboxService } from '../inbox/inbox.service';

/** Who a station needs to know about the people on it. */
const toVolunteer = (a: VolunteerAssignment) => ({
  id: a.id,
  station_id: a.station_id,
  user_id: a.user_id,
  notes: a.notes,
  confirmed: a.confirmed,
  user: a.user
    ? { id: a.user.id, name: a.user.name, avatar_url: a.user.avatar_url }
    : null,
});

@Injectable()
export class VolunteersService {
  constructor(
    @InjectRepository(VolunteerStation)
    private readonly stationRepo: Repository<VolunteerStation>,
    @InjectRepository(VolunteerAssignment)
    private readonly assignmentRepo: Repository<VolunteerAssignment>,
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    private readonly inbox: InboxService,
  ) {}

  // ── Stations ─────────────────────────────────────────────────────────────

  async createStation(
    eventId: string,
    dto: CreateStationDto,
    userId: string,
  ): Promise<VolunteerStation> {
    const event = await this.findEventOrFail(eventId, true);
    await this.assertOrganiser(event, userId);
    assertModuleEnabled(event.club?.settings, ClubModule.VOLUNTEERS);

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (endTime <= startTime) {
      throw new BadRequestException('The shift must end after it starts.');
    }
    if (endTime.getTime() - startTime.getTime() > 24 * 3600e3) {
      throw new BadRequestException('A shift can be at most 24 hours long.');
    }
    if (endTime < new Date()) {
      throw new BadRequestException('That shift has already ended.');
    }

    return this.stationRepo.save(
      this.stationRepo.create({
        event_id: eventId,
        name: dto.name,
        capacity: dto.capacity ?? 1,
        start_time: startTime,
        end_time: endTime,
      }),
    );
  }

  /** Stations for an event with the people on each. Organisers only. */
  async getStations(
    eventId: string,
    userId: string,
    page: number = 1,
    limit: number = 50,
  ) {
    const event = await this.findEventOrFail(eventId);
    await this.assertOrganiser(event, userId);

    const [stations, total] = await this.stationRepo.findAndCount({
      where: { event_id: eventId },
      order: { start_time: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const assignments = stations.length
      ? await this.assignmentRepo.find({
          where: { station_id: In(stations.map((s) => s.id)) },
          relations: ['user'],
          order: { created_at: 'ASC' },
        })
      : [];

    const byStation = new Map<string, ReturnType<typeof toVolunteer>[]>();
    for (const a of assignments) {
      const list = byStation.get(a.station_id) ?? [];
      list.push(toVolunteer(a));
      byStation.set(a.station_id, list);
    }

    return {
      data: stations.map((s) => ({
        ...s,
        assignments: byStation.get(s.id) ?? [],
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async deleteStation(stationId: string, userId: string): Promise<void> {
    const station = await this.findStationOrFail(stationId);
    const event = await this.findEventOrFail(station.event_id);
    await this.assertOrganiser(event, userId);
    await this.stationRepo.delete({ id: stationId });
  }

  // ── Assignments ───────────────────────────────────────────────────────────

  /** Puts a club volunteer (or core/lead) on a station and tells them. */
  async assignVolunteer(
    stationId: string,
    dto: AssignVolunteerDto,
    callerId: string,
  ) {
    const station = await this.findStationOrFail(stationId);
    const event = await this.findEventOrFail(station.event_id);
    await this.assertOrganiser(event, callerId);

    const target = await this.membershipRepo.findOne({
      where: {
        club_id: In(await organiserClubIds(this.membershipRepo.manager, event)),
        user_id: dto.userId,
        role: In(SCANNER_ROLES),
      },
    });
    if (!target || !SCANNER_ROLES.includes(target.role)) {
      throw new BadRequestException(
        'Only the club’s volunteers, core team and leads can take a station.',
      );
    }

    const taken = await this.assignmentRepo.count({
      where: { station_id: stationId },
    });
    if (taken >= station.capacity) {
      throw new BadRequestException(
        `"${station.name}" already has ${station.capacity} volunteer${station.capacity === 1 ? '' : 's'}.`,
      );
    }

    let saved: VolunteerAssignment;
    try {
      saved = await this.assignmentRepo.save(
        this.assignmentRepo.create({
          station_id: stationId,
          user_id: dto.userId,
          assigned_by: callerId,
          notes: dto.notes ?? null,
          confirmed: false,
        }),
      );
    } catch (err: unknown) {
      if ((err as { code?: string }).code === '23505') {
        throw new ConflictException('They are already on this station.');
      }
      throw err;
    }

    void this.inbox.notify(dto.userId, {
      kind: 'volunteer_assigned',
      title: `You're on "${station.name}" for ${event.title}`,
      body: 'Open the event to confirm your shift.',
      link: `/events/${event.id}`,
    });
    return toVolunteer(saved);
  }

  async removeAssignment(assignmentId: string, userId: string): Promise<void> {
    const assignment = await this.assignmentRepo.findOne({
      where: { id: assignmentId },
      relations: ['station'],
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    const event = await this.findEventOrFail(assignment.station.event_id);
    await this.assertOrganiser(event, userId);
    await this.assignmentRepo.delete({ id: assignmentId });
  }

  /** A volunteer confirms they will turn up for their own shift. */
  async confirmAssignment(assignmentId: string, userId: string) {
    const assignment = await this.assignmentRepo.findOne({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');
    if (assignment.user_id !== userId) {
      throw new ForbiddenException('You can only confirm your own shift.');
    }
    assignment.confirmed = true;
    return toVolunteer(await this.assignmentRepo.save(assignment));
  }

  /** The caller's shifts for an event. */
  async getMyAssignment(eventId: string, userId: string) {
    await this.findEventOrFail(eventId);
    const rows = await this.assignmentRepo
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.station', 'station')
      .where('station.event_id = :eventId', { eventId })
      .andWhere('assignment.user_id = :userId', { userId })
      .orderBy('station.start_time', 'ASC')
      .getMany();
    return rows.map((a) => ({
      ...toVolunteer(a),
      station: {
        id: a.station.id,
        name: a.station.name,
        start_time: a.station.start_time,
        end_time: a.station.end_time,
      },
    }));
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findEventOrFail(eventId: string, withClub = false) {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: withClub ? ['club'] : [],
    });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async findStationOrFail(stationId: string) {
    const station = await this.stationRepo.findOne({
      where: { id: stationId },
    });
    if (!station) throw new NotFoundException('Station not found');
    return station;
  }

  private async assertOrganiser(
    event: { id: string; club_id: string },
    userId: string,
  ) {
    if (!(await isEventOrganiser(this.membershipRepo.manager, event, userId))) {
      throw new ForbiddenException(
        'Only the organising clubs’ leads and core team can do this.',
      );
    }
  }
}
