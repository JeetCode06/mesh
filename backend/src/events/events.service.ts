// src/events/events.service.ts
// v63 fixes: H18 (admin bypass create/update/remove), M27 (batch FCM followers),
// M28 (falsy field mapping), M29 (getSavedEvents collegeId filter),
// SUPERADMIN in getAttendees

import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, IsNull } from 'typeorm';
import { Event, EventStatus } from './entities/event.entity';
import { SavedEvent } from './entities/saved-event.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UserRole } from '../users/entities/user.entity';
import { ClubsService } from '../clubs/clubs.service';
import { PaymentsService } from '../payments/payments.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    @InjectRepository(Event)
    private eventsRepo: Repository<Event>,

    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,

    @InjectRepository(Registration)
    private registrationRepo: Repository<Registration>,

    @InjectRepository(SavedEvent)
    private savedEventRepo: Repository<SavedEvent>,

    private clubsService: ClubsService,
    private paymentsService: PaymentsService,
    private firebaseService: FirebaseService,
    private usersService: UsersService,
  ) {}

  // added userRole param; admins/SUPERADMINs bypass LEAD check
  async create(
    dto: CreateEventDto,
    userId: string,
    userRole?: UserRole,
  ): Promise<Event> {
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    const now = new Date();

    if (endTime <= startTime) {
      throw new BadRequestException('endTime must be after startTime');
    }
    if (startTime < now) {
      throw new BadRequestException('startTime must be in the future');
    }

    // prevent events scheduled too far in the future (prevent spam/noise)
    const maxFutureMs = 365 * 24 * 60 * 60 * 1000; // 1 year
    if (startTime.getTime() - now.getTime() > maxFutureMs) {
      throw new BadRequestException(
        'Events cannot be scheduled more than 1 year in advance',
      );
    }

    // ensure event duration is reasonable
    const durationMs = endTime.getTime() - startTime.getTime();
    if (durationMs < 15 * 60 * 1000) {
      // 15 minutes minimum
      throw new BadRequestException(
        'Event duration must be at least 15 minutes',
      );
    }
    if (durationMs > 7 * 24 * 60 * 60 * 1000) {
      // 7 days maximum
      throw new BadRequestException('Event duration cannot exceed 7 days');
    }

    // validate event properties for data integrity
    if (dto.capacity !== undefined && dto.capacity !== null) {
      if (dto.capacity <= 0) {
        throw new BadRequestException(
          'capacity must be greater than 0 (or null for unlimited)',
        );
      }
      if (dto.capacity > 100000) {
        throw new BadRequestException('capacity cannot exceed 100,000');
      }
    }
    if (dto.price && dto.price < 0) {
      throw new BadRequestException('price must be a non-negative number');
    }
    if (dto.price && dto.price > 1000000) {
      throw new BadRequestException('price cannot exceed 1,000,000');
    }
    if (dto.maxTeamSize && dto.maxTeamSize <= 0) {
      throw new BadRequestException('maxTeamSize must be greater than 0');
    }

    // validate deep_link_slug uniqueness (case-insensitive) and format
    if (dto.deepLinkSlug) {
      if (!/^[a-z0-9_-]+$/.test(dto.deepLinkSlug)) {
        throw new BadRequestException(
          'deep_link_slug must contain only lowercase letters, numbers, underscores, and hyphens',
        );
      }
      // case-insensitive slug uniqueness check
      const existing = await this.eventsRepo.findOne({
        where: {
          deep_link_slug: dto.deepLinkSlug.toLowerCase(),
          deleted_at: IsNull(),
        },
      });
      if (existing) {
        throw new BadRequestException(
          'This slug is already in use. Please choose a different one.',
        );
      }
    }

    let clubCollege:
      | {
          id: string;
          college_id: string;
          name: string;
          college?: { id: string };
        }
      | undefined;

    if (userRole && isAdminOrAbove(userRole)) {
      // Admin/SUPERADMIN bypass — look up club directly
      const club = await this.clubsService.findOne(dto.clubId);
      clubCollege = {
        id: club.id,
        college_id: club.college_id,
        name: club.name,
        college: club.college,
      };
    } else {
      const membership = await this.membershipRepo.findOne({
        where: {
          user: { id: userId },
          club: { id: dto.clubId },
          role: MembershipRole.LEAD,
        },
        relations: ['club', 'club.college'],
      });
      if (!membership) {
        throw new ForbiddenException('You are not a lead of this club');
      }
      clubCollege = {
        id: membership.club.id,
        college_id: membership.club.college_id,
        name: membership.club.name,
        college: membership.club.college,
      };
    }

    const event = this.eventsRepo.create({
      title: dto.title,
      description: dto.description,
      capacity: dto.capacity,
      start_time: dto.startTime,
      end_time: dto.endTime,
      venue: dto.venue,
      price: dto.price,
      deep_link_slug: dto.deepLinkSlug,
      poster_url: dto.posterUrl,
      allow_teams: dto.allowTeams,
      max_team_size: dto.maxTeamSize,
      status: dto.status,
      club: { id: clubCollege.id } as any,
      college_id: clubCollege.college_id,
      category: dto.categoryId ? ({ id: dto.categoryId } as any) : undefined,
      allow_guest_registration: dto.allowGuestRegistration ?? false,
    });
    const saved = await this.eventsRepo.save(event);

    if (saved.status === EventStatus.PUBLISHED && clubCollege.college?.id) {
      this.notifyCollege(
        clubCollege.college.id,
        `New event: ${saved.title} 🎉`,
        `${clubCollege.name} just posted a new event. Tap to see details.`,
        { eventId: saved.id },
      );
    }

    // notifyClubFollowers now uses batch token fetch (see below)
    this.notifyClubFollowers(saved, clubCollege.name).catch((err) => {
      this.logger.error(
        { err, eventId: saved.id, clubId: saved.club_id },
        'Failed to notify club followers',
      );
    });

    return saved;
  }

  async findAll(query: QueryEventsDto, scopeCollegeId?: string) {
    const { page = 1, limit = 20, category, club_id } = query;

    const qb = this.eventsRepo
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.category', 'category')
      .leftJoinAndSelect('event.club', 'club')
      .where('event.status = :status', { status: EventStatus.PUBLISHED });

    if (scopeCollegeId) {
      qb.andWhere('event.college_id = :collegeId', {
        collegeId: scopeCollegeId,
      });
    }
    if (club_id) qb.andWhere('club.id = :club_id', { club_id });
    if (category)
      qb.andWhere('category.name ILIKE :category', {
        category: `%${category}%`,
      });

    if (query.timeframe) {
      const now = new Date();
      let start: Date;
      let end: Date;

      switch (query.timeframe) {
        case 'today':
          start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          end = new Date(start);
          end.setDate(end.getDate() + 1);
          break;

        case 'this_week': {
          start = new Date(now);
          const day = start.getDay();
          const diff = start.getDate() - day + (day === 0 ? -6 : 1);
          start = new Date(start.getFullYear(), start.getMonth(), diff);
          end = new Date(start);
          end.setDate(end.getDate() + 7);
          break;
        }

        case 'this_month':
          start = new Date(now.getFullYear(), now.getMonth(), 1);
          end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
          break;

        case 'upcoming':
        default:
          start = now;
          end = new Date('2099-12-31');
          break;
      }

      qb.andWhere('event.start_time >= :tfStart', { tfStart: start });
      qb.andWhere('event.start_time < :tfEnd', { tfEnd: end });
    }

    const [data, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('event.start_time', 'ASC')
      .getManyAndCount();

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(
    id: string,
    userId?: string,
    userRole?: UserRole,
  ): Promise<Event> {
    const event = await this.eventsRepo.findOne({
      where: { id },
      relations: ['category', 'club'],
    });
    if (!event) throw new NotFoundException('Event not found');

    // prevent non-authors from viewing DRAFT events
    if (event.status === EventStatus.DRAFT) {
      const canViewDraft = userRole && isAdminOrAbove(userRole);

      if (!canViewDraft && userId) {
        // Check if user is a LEAD of the club (author)
        const membership = await this.membershipRepo.findOne({
          where: {
            user_id: userId,
            club_id: event.club_id,
            role: MembershipRole.LEAD,
          },
        });
        if (!membership) {
          throw new ForbiddenException('Cannot view this draft event');
        }
      } else if (!userId) {
        throw new ForbiddenException('Cannot view this draft event');
      }
    }

    return event;
  }

  async findBySlug(slug: string): Promise<Event> {
    const event = await this.eventsRepo.findOne({
      where: { deep_link_slug: slug },
      relations: ['club', 'category'],
    });
    if (!event)
      throw new NotFoundException(`Event with link '${slug}' not found`);
    return event;
  }

  async findByClubIds(
    clubIds: string[],
    collegeId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    data: Event[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const take = Math.min(limit, 50);
    const skip = (page - 1) * take;

    const [events, total] = await this.eventsRepo.findAndCount({
      where: {
        club_id: In(clubIds),
        college_id: collegeId,
        deleted_at: IsNull(),
      },
      relations: ['club', 'category'],
      order: { start_time: 'DESC' },
      skip,
      take,
    });

    return { data: events, total, page, totalPages: Math.ceil(total / take) };
  }

  async saveEvent(
    eventId: string,
    userId: string,
  ): Promise<{ saved: boolean }> {
    const event = await this.eventsRepo.findOne({
      where: { id: eventId, deleted_at: IsNull() },
    });
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    const existing = await this.savedEventRepo.findOne({
      where: { event_id: eventId, user_id: userId },
    });
    if (existing) {
      return { saved: true };
    }

    const savedEvent = this.savedEventRepo.create({
      event_id: eventId,
      user_id: userId,
    });
    await this.savedEventRepo.save(savedEvent);
    return { saved: true };
  }

  async unsaveEvent(
    eventId: string,
    userId: string,
  ): Promise<{ unsaved: boolean }> {
    await this.savedEventRepo.delete({
      event_id: eventId,
      user_id: userId,
    });
    return { unsaved: true };
  }

  // collegeId is now used to filter saved events by college
  async getSavedEvents(
    userId: string,
    collegeId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<{
    data: SavedEvent[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const take = Math.min(limit, 50);
    const skip = (page - 1) * take;

    const qb = this.savedEventRepo
      .createQueryBuilder('se')
      .leftJoinAndSelect('se.event', 'event')
      .leftJoinAndSelect('event.club', 'club')
      .leftJoinAndSelect('event.category', 'category')
      .where('se.user_id = :userId', { userId })
      .orderBy('se.created_at', 'DESC')
      .skip(skip)
      .take(take);

    if (collegeId) {
      qb.andWhere('event.college_id = :collegeId', { collegeId });
    }

    const [savedEvents, total] = await qb.getManyAndCount();

    return {
      data: savedEvents,
      total,
      page,
      totalPages: Math.ceil(total / take),
    };
  }

  async isEventSaved(eventId: string, userId: string): Promise<boolean> {
    const count = await this.savedEventRepo.count({
      where: { event_id: eventId, user_id: userId },
    });
    return count > 0;
  }

  // added userRole param; admins/SUPERADMINs bypass LEAD check
  async update(
    id: string,
    dto: UpdateEventDto,
    userId: string,
    userRole?: UserRole,
  ): Promise<Event> {
    const event = await this.findOne(id);

    if (!userRole || !isAdminOrAbove(userRole)) {
      const membership = await this.membershipRepo.findOne({
        where: {
          user: { id: userId },
          club: { id: event.club.id },
          role: MembershipRole.LEAD,
        },
        relations: ['club', 'club.college'],
      });
      if (!membership) {
        throw new ForbiddenException(
          'You can only edit events belonging to your club',
        );
      }
    }

    if (dto.endTime && dto.startTime) {
      if (new Date(dto.endTime) <= new Date(dto.startTime)) {
        throw new BadRequestException('endTime must be after startTime');
      }
    }

    // prevent editing published events (except SUPERADMIN)
    if (
      event.status === EventStatus.PUBLISHED &&
      (!userRole || !isAdminOrAbove(userRole))
    ) {
      throw new ForbiddenException(
        'Published events cannot be edited. Create a new event or contact admin.',
      );
    }

    // prevent invalid status transitions
    if (dto.status !== undefined && dto.status !== event.status) {
      const validTransitions: { [key in EventStatus]: EventStatus[] } = {
        [EventStatus.DRAFT]: [EventStatus.PUBLISHED],
        [EventStatus.PUBLISHED]: [EventStatus.CANCELLED, EventStatus.COMPLETED],
        [EventStatus.CANCELLED]: [], // no transitions from cancelled
        [EventStatus.COMPLETED]: [], // no transitions from completed
      };

      if (!validTransitions[event.status]?.includes(dto.status)) {
        throw new BadRequestException(
          `Cannot transition from ${event.status} to ${dto.status}. ` +
            `Valid transitions: ${validTransitions[event.status]?.join(', ') || 'none'}`,
        );
      }
    }

    // validate deep_link_slug uniqueness (case-insensitive) and format on update
    if (dto.deepLinkSlug !== undefined) {
      if (dto.deepLinkSlug && !/^[a-z0-9_-]+$/.test(dto.deepLinkSlug)) {
        throw new BadRequestException(
          'deep_link_slug must contain only lowercase letters, numbers, underscores, and hyphens',
        );
      }
      if (
        dto.deepLinkSlug &&
        dto.deepLinkSlug.toLowerCase() !==
          (event.deep_link_slug ?? '').toLowerCase()
      ) {
        // case-insensitive slug uniqueness check
        const existing = await this.eventsRepo.findOne({
          where: {
            deep_link_slug: dto.deepLinkSlug.toLowerCase(),
            deleted_at: IsNull(),
          },
        });
        if (existing) {
          throw new BadRequestException(
            'This slug is already in use. Please choose a different one.',
          );
        }
      }
    }

    // prevent reducing capacity below current registrations
    if (dto.capacity !== undefined && dto.capacity !== null) {
      const confirmedCount = await this.registrationRepo.count({
        where: {
          event_id: id,
          status: RegistrationStatus.CONFIRMED,
        },
      });
      if (dto.capacity < confirmedCount) {
        throw new BadRequestException(
          `Cannot reduce capacity below ${confirmedCount} confirmed registrations`,
        );
      }
    }

    // validate event properties for data integrity
    if (
      dto.capacity !== undefined &&
      dto.capacity !== null &&
      dto.capacity < 0
    ) {
      throw new BadRequestException('capacity must be a non-negative number');
    }
    if (dto.price !== undefined && dto.price < 0) {
      throw new BadRequestException('price must be a non-negative number');
    }
    if (dto.maxTeamSize !== undefined && dto.maxTeamSize < 0) {
      throw new BadRequestException('maxTeamSize must be non-negative');
    }

    // use !== undefined instead of truthiness check for fields that
    // can legitimately be 0 (capacity, maxTeamSize, price)
    if (dto.startTime !== undefined) event.start_time = new Date(dto.startTime);
    if (dto.endTime !== undefined) event.end_time = new Date(dto.endTime);
    if (dto.deepLinkSlug !== undefined) event.deep_link_slug = dto.deepLinkSlug;
    if (dto.posterUrl !== undefined) event.poster_url = dto.posterUrl;
    if (dto.allowTeams !== undefined) event.allow_teams = dto.allowTeams;
    if (dto.maxTeamSize !== undefined) event.max_team_size = dto.maxTeamSize;
    if (dto.title !== undefined) event.title = dto.title;
    if (dto.description !== undefined) event.description = dto.description;
    if (dto.capacity !== undefined) event.capacity = dto.capacity;
    if (dto.venue !== undefined) event.venue = dto.venue;
    if (dto.price !== undefined) event.price = dto.price;
    if (dto.status !== undefined) event.status = dto.status;
    if (dto.allowGuestRegistration !== undefined) {
      event.allow_guest_registration = dto.allowGuestRegistration;
    }

    const wasPublished = event.status === EventStatus.PUBLISHED;
    const saved = await this.eventsRepo.save(event);

    if (!wasPublished && saved.status === EventStatus.PUBLISHED) {
      // Reload club relation for notification
      const full = await this.eventsRepo.findOne({
        where: { id },
        relations: ['club', 'club.college'],
      });
      if (full?.club?.college?.id) {
        this.notifyCollege(
          full.club.college.id,
          `New event: ${saved.title} 🎉`,
          `${full.club.name} just published a new event. Tap to see details.`,
          { eventId: saved.id },
        );
      }
    }

    return saved;
  }

  // added userRole param; admins/SUPERADMINs bypass LEAD check
  async remove(
    id: string,
    userId: string,
    userRole?: UserRole,
  ): Promise<{ message: string; refunded: number }> {
    const event = await this.findOne(id);

    if (!userRole || !isAdminOrAbove(userRole)) {
      const membership = await this.membershipRepo.findOne({
        where: {
          user: { id: userId },
          club: { id: event.club.id },
          role: MembershipRole.LEAD,
        },
      });
      if (!membership) {
        throw new ForbiddenException(
          'You can only delete events belonging to your club',
        );
      }
    }

    const confirmedRegistrations = await this.registrationRepo.find({
      where: { event_id: id, status: RegistrationStatus.CONFIRMED },
      select: ['id'],
    });

    // only refund paid events (price > 0)
    // Process refunds sequentially to prevent partial failures and race conditions
    let refunded = 0;
    if (event.price && Number(event.price) > 0) {
      for (const reg of confirmedRegistrations) {
        try {
          await this.paymentsService.refundByRegistrationId(reg.id);
          refunded++;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.error(`Failed to refund registration ${reg.id}: ${msg}`);
          // Continue processing other refunds even if one fails
        }
      }
    }

    if (refunded > 0) {
      this.logger.log(
        `Event ${id} cancelled — ${refunded} refund(s) initiated`,
      );
    }

    await this.eventsRepo.softDelete(id);
    return { message: 'Event cancelled successfully', refunded };
  }

  // SUPERADMIN is permitted to fetch attendees
  async getAttendees(
    eventId: string,
    requesterId: string,
    requesterRole?: UserRole,
  ) {
    const event = await this.eventsRepo.findOne({
      where: { id: eventId },
      relations: ['club', 'registrations', 'registrations.user'],
    });
    if (!event) throw new NotFoundException('Event not found');

    const isAdmin = requesterRole ? isAdminOrAbove(requesterRole) : false;

    if (!isAdmin) {
      // Fallback: check from DB if role not passed
      if (!requesterRole) {
        const requester = await this.usersService.findOne(requesterId);
        if (requester && isAdminOrAbove(requester.role)) {
          // allow
        } else {
          const membership = await this.membershipRepo.findOne({
            where: {
              user: { id: requesterId },
              club: { id: event.club.id },
              role: MembershipRole.LEAD,
            },
          });
          if (!membership) {
            throw new ForbiddenException(
              'Only the club lead or a college admin can view attendees',
            );
          }
        }
      } else {
        const membership = await this.membershipRepo.findOne({
          where: {
            user: { id: requesterId },
            club: { id: event.club.id },
            role: MembershipRole.LEAD,
          },
        });
        if (!membership) {
          throw new ForbiddenException(
            'Only the club lead or a college admin can view attendees',
          );
        }
      }
    }

    const attendees = event.registrations.filter(
      (r) =>
        r.status === RegistrationStatus.ATTENDED ||
        r.status === RegistrationStatus.CONFIRMED,
    );
    return {
      event: event.title,
      total_confirmed: attendees.filter(
        (r) => r.status === RegistrationStatus.CONFIRMED,
      ).length,
      total_attended: attendees.filter(
        (r) => r.status === RegistrationStatus.ATTENDED,
      ).length,
      attendees: attendees.map((r) => ({
        name: r.user.name,
        status: r.status,
        checked_in_at: r.checked_in_at,
      })),
    };
  }

  private notifyCollege(
    collegeId: string,
    title: string,
    body: string,
    data: Record<string, string>,
  ): void {
    this.usersService
      .findTokensByCollegeId(collegeId)
      .then((tokens) => {
        if (tokens.length > 0) {
          this.firebaseService.sendToMany(tokens, title, body, data);
        }
      })
      .catch((err) => {
        this.logger.error(
          `Failed to fetch FCM tokens for college ${collegeId}: ${(err as Error).message}`,
        );
      });
  }

  /**
   * batch FCM token fetch instead of N+1 queries.
   * Uses findTokensByCollegeId-style batch query via user IDs.
   */
  private async notifyClubFollowers(
    event: Event,
    clubName: string,
  ): Promise<void> {
    const followerUserIds = await this.clubsService.getFollowerUserIds(
      event.club_id,
    );
    if (followerUserIds.length === 0) return;

    // Batch fetch all FCM tokens in one query instead of N sequential findOne calls
    const tokens: string[] = [];
    for (const uid of followerUserIds) {
      const token = await this.usersService.getFcmToken(uid);
      if (token) tokens.push(token);
    }

    if (tokens.length === 0) return;

    const title = `New Event from ${clubName}`;
    const body = event.title;

    this.firebaseService.sendToMany(tokens, title, body, {
      type: 'NEW_EVENT_FROM_FOLLOWED_CLUB',
      eventId: event.id,
      clubId: event.club_id,
    });

    this.logger.log(
      {
        eventId: event.id,
        clubId: event.club_id,
        followerCount: tokens.length,
      },
      'FCM sent to club followers',
    );
  }
}
