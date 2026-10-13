import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { VolunteerStation } from './entities/volunteer-station.entity';
import { VolunteerAssignment } from './entities/volunteer-assignment.entity';
import { CreateStationDto } from './dto/create-station.dto';
import { AssignVolunteerDto } from './dto/assign-volunteer.dto';
import { Event } from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { UserRole } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

const ASSIGNABLE_ROLES: MembershipRole[] = [
  MembershipRole.VOLUNTEER,
  MembershipRole.LEAD,
  MembershipRole.ADMIN,
];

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

    private readonly usersService: UsersService,
    private readonly firebaseService: FirebaseService,

    @InjectPinoLogger(VolunteersService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Stations ─────────────────────────────────────────────────────────────

  /**
   * POST /events/:id/stations
   * Creates a volunteer station for an event. Club Lead or Admin only.
   */
  async createStation(
    eventId: string,
    dto: CreateStationDto,
    userId: string,
    userRole: UserRole,
  ): Promise<VolunteerStation> {
    const event = await this.findEventOrFail(eventId);
    await this.assertClubLead(event.club_id, userId, userRole);

    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    const now = new Date();

    // validate station times are not in the past
    if (startTime < now) {
      throw new BadRequestException('Station startTime cannot be in the past');
    }

    if (endTime <= startTime) {
      throw new BadRequestException('endTime must be after startTime');
    }

    // Ensure station duration doesn't exceed 24 hours
    const durationHours =
      (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
    if (durationHours > 24) {
      throw new BadRequestException('Station duration cannot exceed 24 hours');
    }

    const station = this.stationRepo.create({
      event_id: eventId,
      name: dto.name,
      capacity: dto.capacity ?? 1,
      start_time: startTime,
      end_time: endTime,
    });

    return this.stationRepo.save(station);
  }

  /**
   * GET /events/:id/stations
   * Returns paginated stations for an event with their assignments.
   * Club Lead or Admin only.
   * add pagination support to prevent loading all stations at once
   */
  async getStations(
    eventId: string,
    userId: string,
    userRole: UserRole,
    page: number = 1,
    limit: number = 50,
  ) {
    const event = await this.findEventOrFail(eventId);
    await this.assertClubLead(event.club_id, userId, userRole);

    const skip = (page - 1) * limit;
    const [stations, total] = await this.stationRepo.findAndCount({
      where: { event_id: eventId },
      order: { start_time: 'ASC' },
      skip,
      take: limit,
    });

    const assignments = await this.assignmentRepo.find({
      where: { station_id: In(stations.map((s) => s.id)) },
      relations: ['user'],
    });

    // Group assignments by station_id and attach
    const byStation = new Map<string, VolunteerAssignment[]>();
    for (const a of assignments) {
      const list = byStation.get(a.station_id) ?? [];
      list.push(a);
      byStation.set(a.station_id, list);
    }

    const data = stations.map((s) => ({
      ...s,
      assignments: byStation.get(s.id) ?? [],
    }));

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  // ── Assignments ───────────────────────────────────────────────────────────

  /**
   * POST /stations/:id/assign
   * Assigns a volunteer to a station. Club Lead or Admin only.
   * The target user must have VOLUNTEER, LEAD, or ADMIN membership in the club.
   */
  async assignVolunteer(
    stationId: string,
    dto: AssignVolunteerDto,
    callerId: string,
    callerRole: UserRole,
  ): Promise<VolunteerAssignment> {
    const station = await this.findStationOrFail(stationId);
    const event = await this.findEventOrFail(station.event_id);

    await this.assertClubLead(event.club_id, callerId, callerRole);

    // Validate target user has an eligible membership role in the club
    const targetMembership = await this.membershipRepo.findOne({
      where: { club_id: event.club_id, user_id: dto.userId },
    });
    if (
      !targetMembership ||
      !ASSIGNABLE_ROLES.includes(targetMembership.role)
    ) {
      throw new ForbiddenException(
        'The user must be a VOLUNTEER, LEAD, or ADMIN of this club to be assigned.',
      );
    }

    // Enforce capacity
    const currentCount = await this.assignmentRepo.count({
      where: { station_id: stationId },
    });
    if (currentCount >= station.capacity) {
      throw new BadRequestException(
        `Station "${station.name}" is already at full capacity (${station.capacity}).`,
      );
    }

    try {
      const assignment = this.assignmentRepo.create({
        station_id: stationId,
        user_id: dto.userId,
        assigned_by: callerId,
        notes: dto.notes ?? null,
        confirmed: false,
      });
      const saved = await this.assignmentRepo.save(assignment);

      // Fire-and-forget FCM push to the assignee
      void this.sendAssignmentPush(dto.userId, station.name, event.title);

      return saved;
    } catch (err: unknown) {
      const pg = err as { code?: string };
      if (pg.code === '23505') {
        throw new ConflictException(
          'This volunteer is already assigned to this station.',
        );
      }
      throw err;
    }
  }

  /**
   * PATCH /assignments/:id/confirm
   * Volunteer confirms their own assignment.
   */
  async confirmAssignment(
    assignmentId: string,
    userId: string,
  ): Promise<VolunteerAssignment> {
    const assignment = await this.assignmentRepo.findOne({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Assignment not found');

    if (assignment.user_id !== userId) {
      throw new ForbiddenException('You can only confirm your own assignment.');
    }

    assignment.confirmed = true;
    return this.assignmentRepo.save(assignment);
  }

  /**
   * GET /events/:id/my-assignment
   * Returns the calling volunteer's assignment(s) for an event.
   */
  async getMyAssignment(
    eventId: string,
    userId: string,
  ): Promise<VolunteerAssignment[]> {
    await this.findEventOrFail(eventId);

    // Join through station to filter by event
    return this.assignmentRepo
      .createQueryBuilder('assignment')
      .innerJoinAndSelect('assignment.station', 'station')
      .where('station.event_id = :eventId', { eventId })
      .andWhere('assignment.user_id = :userId', { userId })
      .orderBy('station.start_time', 'ASC')
      .getMany();
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findEventOrFail(eventId: string): Promise<Event> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async findStationOrFail(
    stationId: string,
  ): Promise<VolunteerStation> {
    const station = await this.stationRepo.findOne({
      where: { id: stationId },
    });
    if (!station) throw new NotFoundException('Station not found');
    return station;
  }

  /**
   * Asserts that userId is a LEAD of clubId, or that userRole is ADMIN/SUPERADMIN.
   * Mirrors the assertClubLead pattern from RecruitmentService.
   */
  private async assertClubLead(
    clubId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<void> {
    if (userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN) return;

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only club leads or admins can perform this action.',
      );
    }
  }

  /**
   * Sends an FCM push to the assigned volunteer.
   * Swallows all errors — a push failure must never affect the API response.
   */
  private async sendAssignmentPush(
    userId: string,
    stationName: string,
    eventTitle: string,
  ): Promise<void> {
    try {
      const token = await this.usersService.getFcmToken(userId);
      if (!token) return;

      await this.firebaseService.sendToDevice(
        token,
        `You've been assigned! 📋`,
        `You're on "${stationName}" for ${eventTitle}. Tap to confirm.`,
        { type: 'volunteer_assignment', stationName, eventTitle },
      );
    } catch (err: unknown) {
      this.logger.warn(
        { err, userId, stationName },
        'FCM push failed for volunteer assignment',
      );
    }
  }
}
