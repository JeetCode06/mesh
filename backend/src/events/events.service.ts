import { IntegrationsService } from '../integrations/integrations.service';
import { isEventOrganiser } from './event-organisers';
import { EventCohost } from './entities/event-cohost.entity';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, IsNull } from 'typeorm';
import { Event, EventStatus, EventVisibility } from './entities/event.entity';
import { validateForm } from '../common/forms/form';
import { VenuesService } from '../venues/venues.service';
import { roomLabel } from '../venues/entities/venue.entity';
import { InboxService } from '../inbox/inbox.service';
import { SavedEvent } from './entities/saved-event.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { QueryEventsDto } from './dto/query-events.dto';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { ClubsService } from '../clubs/clubs.service';
import { PaymentsService } from '../payments/payments.service';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';

/** List views never carry the meeting link; see findForViewer. */
const withoutMeetingLink = (event: Event): Event => ({
  ...event,
  meeting_link: null,
});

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
    private venuesService: VenuesService,
    private inbox: InboxService,
    private integrations: IntegrationsService,
  ) {}
  /** Tells the host club's webhooks an event went live. */
  private emitPublished(e: Event) {
    const web = (process.env.FRONTEND_URL ?? '').replace(/\/+$/, '');
    void this.integrations.emit(e.club_id, 'event.published', {
      event: {
        id: e.id,
        title: e.title,
        start_time: e.start_time,
        end_time: e.end_time,
        is_online: e.is_online,
        venue: e.is_online ? null : e.venue,
        price: Number(e.price),
        visibility: e.visibility,
        url: web ? `${web}/events/${e.id}` : null,
      },
    });
  }

  async create(dto: CreateEventDto, userId: string): Promise<Event> {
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
      if (dto.capacity < 0) {
        throw new BadRequestException('capacity cannot be negative');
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

    {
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

    const placement = await this.resolvePlacement(
      dto,
      startTime,
      endTime,
      null,
    );

    const event = this.eventsRepo.create({
      title: dto.title,
      description: dto.description,
      capacity: dto.capacity,
      start_time: dto.startTime,
      end_time: dto.endTime,
      ...placement,
      contacts: dto.contacts ?? [],
      visibility: dto.visibility ?? EventVisibility.PUBLIC,
      registration_form: validateForm(dto.registrationForm),
      requires_approval: dto.requiresApproval ?? false,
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

    if (saved.status === EventStatus.PUBLISHED) this.emitPublished(saved);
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

  async findAll(query: QueryEventsDto) {
    const { page = 1, limit = 20, category, club_id } = query;

    const qb = this.eventsRepo
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.category', 'category')
      .leftJoinAndSelect('event.club', 'club')
      .where('event.status = :status', { status: EventStatus.PUBLISHED })
      .andWhere('event.visibility = :visibility', {
        visibility: EventVisibility.PUBLIC,
      });

    // A club's events include the ones it co-hosts.
    if (club_id) {
      qb.andWhere(
        `(club.id = :club_id OR event.id IN (
           SELECT c.event_id FROM event_cohosts c
            WHERE c.club_id = :club_id AND c.status = 'accepted'))`,
        { club_id },
      );
    }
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
      data: data.map(withoutMeetingLink),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * The shared calendar: every club's published events in a window, so clubs
   * can see what else is on before picking a date. Members-only events show
   * to members of the clubs running them; unlisted ones never show.
   */
  async calendar(from: Date, to: Date, viewerId?: string) {
    if (!(to > from))
      throw new BadRequestException('"to" must be after "from".');
    if (to.getTime() - from.getTime() > 92 * 24 * 3600e3) {
      throw new BadRequestException('Ask for at most three months at a time.');
    }
    const myClubs = viewerId
      ? (
          await this.membershipRepo.find({
            where: { user_id: viewerId },
            select: { club_id: true },
          })
        ).map((m) => m.club_id)
      : [];
    const qb = this.eventsRepo
      .createQueryBuilder('e')
      .innerJoinAndSelect('e.club', 'club')
      .leftJoinAndSelect('e.category', 'category')
      .where('e.status = :published', { published: EventStatus.PUBLISHED })
      .andWhere('e.start_time < :to AND e.end_time > :from', { from, to })
      .orderBy('e.start_time', 'ASC')
      .take(500);
    if (myClubs.length) {
      qb.andWhere(
        `(e.visibility = :public OR (e.visibility = :members AND (e.club_id IN (:...mine) OR e.id IN (
           SELECT c.event_id FROM event_cohosts c WHERE c.status = 'accepted' AND c.club_id IN (:...mine)))))`,
        {
          public: EventVisibility.PUBLIC,
          members: EventVisibility.MEMBERS,
          mine: myClubs,
        },
      );
    } else {
      qb.andWhere('e.visibility = :public', { public: EventVisibility.PUBLIC });
    }
    const events = await qb.getMany();
    return events.map((e) => ({
      id: e.id,
      title: e.title,
      start_time: e.start_time,
      end_time: e.end_time,
      venue: e.is_online ? null : e.venue,
      venue_room_id: e.venue_room_id,
      is_online: e.is_online,
      visibility: e.visibility,
      club: { id: e.club.id, name: e.club.name },
      category: e.category
        ? { id: e.category.id, name: e.category.name }
        : null,
    }));
  }

  /**
   * Every event, drafts included, of the clubs the user leads or is core in.
   * Newest first.
   */
  async findManaged(userId: string): Promise<Event[]> {
    const memberships = await this.membershipRepo.find({
      where: { user_id: userId, role: In(CORE_ROLES) },
    });
    if (memberships.length === 0) return [];
    const clubIds = memberships.map((m) => m.club_id);
    const cohosted = await this.eventsRepo.manager
      .getRepository(EventCohost)
      .find({
        where: { club_id: In(clubIds), status: 'accepted' },
        select: { event_id: true },
      });
    return this.eventsRepo.find({
      where: [
        { club_id: In(clubIds) },
        ...(cohosted.length
          ? [{ id: In(cohosted.map((c) => c.event_id)) }]
          : []),
      ],
      relations: ['club', 'category'],
      order: { start_time: 'DESC' },
      take: 200,
    });
  }

  /**
   * An event as the viewer may see it. Drafts are for the organising club's
   * leads and core team; members-only events for its members. The meeting
   * link goes to organisers, and to confirmed registrants from 30 minutes
   * before the start until an hour after the end.
   */
  async findForViewer(
    where: { id: string } | { deep_link_slug: string },
    viewerId?: string,
  ): Promise<
    Event & {
      can_manage: boolean;
      meeting_link_from: Date | null;
      cohosts: Array<{ id: string; name: string; logo_url: string | null }>;
    }
  > {
    const event = await this.eventsRepo.findOne({
      where,
      relations: ['category', 'club', 'venue_room', 'venue_room.building'],
    });
    if (!event) throw new NotFoundException('Event not found');

    const manager = this.eventsRepo.manager;
    const isOrganiser = viewerId
      ? await isEventOrganiser(manager, event, viewerId)
      : false;

    if (event.status === EventStatus.DRAFT && !isOrganiser) {
      throw new NotFoundException('Event not found');
    }
    // Members-only events are open to members of the host and co-hosts.
    if (
      event.visibility === EventVisibility.MEMBERS &&
      !(
        viewerId &&
        (isOrganiser ||
          (await isEventOrganiser(manager, event, viewerId, [
            MembershipRole.LEAD,
            MembershipRole.CORE,
            MembershipRole.VOLUNTEER,
            MembershipRole.MEMBER,
          ])))
      )
    ) {
      throw new NotFoundException('Event not found');
    }
    const cohosts = await manager.getRepository(EventCohost).find({
      where: { event_id: event.id, status: 'accepted' },
      relations: ['club'],
    });

    const linkFrom = new Date(event.start_time.getTime() - 30 * 60 * 1000);
    const linkUntil = new Date(event.end_time.getTime() + 60 * 60 * 1000);
    let showLink = isOrganiser;
    if (!showLink && viewerId && event.is_online && event.meeting_link) {
      const now = new Date();
      if (now >= linkFrom && now <= linkUntil) {
        const registered = await this.registrationRepo.findOne({
          where: {
            event_id: event.id,
            user_id: viewerId,
            status: In([
              RegistrationStatus.CONFIRMED,
              RegistrationStatus.ATTENDED,
            ]),
          },
        });
        showLink = !!registered;
      }
    }

    return {
      ...(showLink ? event : withoutMeetingLink(event)),
      can_manage: isOrganiser,
      meeting_link_from: event.is_online ? linkFrom : null,
      cohosts: cohosts
        .filter((c) => c.club)
        .map((c) => ({
          id: c.club.id,
          name: c.club.name,
          logo_url: c.club.logo_url ?? null,
        })),
    };
  }

  /**
   * Where the event happens. Online events have no room. A room from the
   * college list fills in the venue name and must be free at that time;
   * otherwise the free-text venue is kept.
   */
  private async resolvePlacement(
    dto: Pick<
      CreateEventDto,
      'isOnline' | 'meetingLink' | 'venueRoomId' | 'venue'
    >,
    start: Date,
    end: Date,
    eventId: string | null,
  ): Promise<{
    is_online: boolean;
    meeting_link: string | null;
    venue_room_id: string | null;
    venue: string;
  }> {
    if (dto.isOnline) {
      return {
        is_online: true,
        meeting_link: dto.meetingLink ?? null,
        venue_room_id: null,
        venue: 'Online',
      };
    }
    if (dto.venueRoomId) {
      const room = await this.venuesService.findRoom(dto.venueRoomId);
      const clashes = await this.venuesService.clashes(
        room.id,
        start,
        end,
        eventId ?? undefined,
      );
      if (clashes.length) {
        const c = clashes[0];
        throw new ConflictException(
          `${roomLabel(room)} is taken then by "${c.title}"` +
            (c.club_name ? ` (${c.club_name})` : '') +
            '. Pick another room or time.',
        );
      }
      return {
        is_online: false,
        meeting_link: null,
        venue_room_id: room.id,
        venue: roomLabel(room),
      };
    }
    return {
      is_online: false,
      meeting_link: null,
      venue_room_id: null,
      venue: dto.venue ?? '',
    };
  }

  async findOne(id: string, userId?: string): Promise<Event> {
    const event = await this.eventsRepo.findOne({
      where: { id },
      relations: ['category', 'club'],
    });
    if (!event) throw new NotFoundException('Event not found');

    // Drafts are visible to the organising clubs' leads and core team only.
    if (event.status === EventStatus.DRAFT) {
      const organiser =
        !!userId &&
        (await isEventOrganiser(this.eventsRepo.manager, event, userId));
      if (!organiser) {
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
  async update(
    id: string,
    dto: UpdateEventDto,
    userId: string,
  ): Promise<Event> {
    const event = await this.findOne(id, userId);

    if (!(await isEventOrganiser(this.eventsRepo.manager, event, userId))) {
      throw new ForbiddenException(
        'Only the organising clubs’ leads and core team can edit this event.',
      );
    }

    if (dto.endTime && dto.startTime) {
      if (new Date(dto.endTime) <= new Date(dto.startTime)) {
        throw new BadRequestException('endTime must be after startTime');
      }
    }

    if (
      event.status === EventStatus.CANCELLED ||
      event.status === EventStatus.COMPLETED
    ) {
      throw new BadRequestException(
        `This event is ${event.status} and can no longer be edited.`,
      );
    }
    const wasPublished = event.status === EventStatus.PUBLISHED;
    const before = {
      start: event.start_time.getTime(),
      end: event.end_time.getTime(),
      venue: event.venue,
      online: event.is_online,
    };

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
      if (dto.capacity > 0 && dto.capacity < confirmedCount) {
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
    const placementChanged =
      dto.isOnline !== undefined ||
      dto.venueRoomId !== undefined ||
      dto.venue !== undefined ||
      dto.meetingLink !== undefined ||
      dto.startTime !== undefined ||
      dto.endTime !== undefined;
    if (placementChanged) {
      Object.assign(
        event,
        await this.resolvePlacement(
          {
            isOnline: dto.isOnline ?? event.is_online,
            meetingLink: dto.meetingLink ?? event.meeting_link ?? undefined,
            venueRoomId:
              dto.venueRoomId === undefined
                ? event.venue_room_id
                : dto.venueRoomId,
            venue: dto.venue ?? event.venue,
          },
          new Date(dto.startTime ?? event.start_time),
          new Date(dto.endTime ?? event.end_time),
          event.id,
        ),
      );
    }
    if (dto.contacts !== undefined) event.contacts = dto.contacts;
    if (dto.visibility !== undefined) event.visibility = dto.visibility;
    if (dto.requiresApproval !== undefined) {
      event.requires_approval = dto.requiresApproval;
    }
    if (dto.registrationForm !== undefined) {
      // Earlier registrations keep the questions they answered.
      event.registration_form = validateForm(dto.registrationForm);
    }
    if (dto.price !== undefined) event.price = dto.price;
    if (dto.status !== undefined) event.status = dto.status;
    if (dto.allowGuestRegistration !== undefined) {
      event.allow_guest_registration = dto.allowGuestRegistration;
    }

    const saved = await this.eventsRepo.save(event);

    // Registrants hear about changes to when and where it happens.
    if (
      wasPublished &&
      saved.status === EventStatus.PUBLISHED &&
      (before.start !== saved.start_time.getTime() ||
        before.end !== saved.end_time.getTime() ||
        before.venue !== saved.venue ||
        before.online !== saved.is_online)
    ) {
      void this.notifyRegistrantsOfChange(saved);
    }

    if (!wasPublished && saved.status === EventStatus.PUBLISHED) {
      this.emitPublished(saved);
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
  async remove(
    id: string,
    userId: string,
  ): Promise<{ message: string; refunded: number }> {
    const event = await this.findOne(id, userId);

    {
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
  async getAttendees(eventId: string, requesterId: string) {
    const event = await this.eventsRepo.findOne({
      where: { id: eventId },
      relations: ['club', 'registrations', 'registrations.user'],
    });
    if (!event) throw new NotFoundException('Event not found');

    if (
      !(await isEventOrganiser(this.eventsRepo.manager, event, requesterId))
    ) {
      throw new ForbiddenException('Only the organisers can see attendees.');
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

  /** Pushes "details changed" to everyone confirmed for the event. */
  private async notifyRegistrantsOfChange(event: Event): Promise<void> {
    try {
      const rows = await this.registrationRepo.find({
        where: { event_id: event.id, status: RegistrationStatus.CONFIRMED },
        select: ['user_id'],
      });
      await this.inbox.notify(
        rows.map((r) => r.user_id),
        {
          kind: 'event_changed',
          title: `${event.title} has changed`,
          body: `Now ${event.start_time.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} at ${event.venue}.`,
          link: `/events/${event.id}`,
        },
      );
    } catch (err) {
      this.logger.error('Failed to notify registrants of a change', err);
    }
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

    const tokens =
      await this.usersService.findFcmTokensForUsers(followerUserIds);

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
