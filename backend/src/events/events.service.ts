import { withoutTrailingSlash } from '../common/utils/url';
import { IntegrationsService } from '../integrations/integrations.service';
import { isEventClubMember, isEventOrganiser } from './event-organisers';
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
import { UsersService } from '../users/users.service';
import {
  attendableBy,
  audienceCollegeIds,
  canAttend,
  EventAudience,
} from './event-audience';
import { CollegesService } from '../colleges/colleges.service';
import { FestsService } from '../fests/fests.service';
import { Fest, FestStatus } from '../fests/entities/fest.entity';

/** List views never carry the meeting link; see findForViewer. */
const withoutMeetingLink = (event: Event): Event => ({
  ...event,
  meeting_link: null,
});

const HOUR = 60 * 60 * 1000;

/** Limits on a new event's time, size and price. */
function checkNewEvent(dto: CreateEventDto): void {
  const start = new Date(dto.startTime).getTime();
  const end = new Date(dto.endTime).getTime();
  const now = Date.now();
  if (end <= start)
    throw new BadRequestException('endTime must be after startTime');
  if (start < now)
    throw new BadRequestException('startTime must be in the future');
  // Far-future events are almost always typos or noise.
  if (start - now > 365 * 24 * HOUR) {
    throw new BadRequestException(
      'Events cannot be scheduled more than 1 year in advance',
    );
  }
  if (end - start < HOUR / 4) {
    throw new BadRequestException('Event duration must be at least 15 minutes');
  }
  if (end - start > 7 * 24 * HOUR) {
    throw new BadRequestException('Event duration cannot exceed 7 days');
  }
  const capacity = dto.capacity ?? 0;
  if (capacity < 0)
    throw new BadRequestException('capacity cannot be negative');
  if (capacity > 100000) {
    throw new BadRequestException('capacity cannot exceed 100,000');
  }
  const price = dto.price ?? 0;
  if (price < 0) {
    throw new BadRequestException('price must be a non-negative number');
  }
  if (price > 1000000) {
    throw new BadRequestException('price cannot exceed 1,000,000');
  }
  if ((dto.maxTeamSize ?? 0) < 0) {
    throw new BadRequestException('maxTeamSize cannot be negative');
  }
}

/** What an event page shows of its fest. */
function festRef(f: Fest) {
  return { id: f.id, name: f.name, starts_on: f.starts_on, ends_on: f.ends_on };
}

/** The college details shown beside events and clubs from many colleges. */
const COLLEGE_FIELDS = [
  'id',
  'slug',
  'short_name',
  'name',
  'city',
  'state',
] as const;

/** Where an event's status may go next. */
const STATUS_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  [EventStatus.DRAFT]: [EventStatus.PUBLISHED],
  [EventStatus.PUBLISHED]: [EventStatus.CANCELLED, EventStatus.COMPLETED],
  [EventStatus.CANCELLED]: [],
  [EventStatus.COMPLETED]: [],
};

/** Copies the fields an edit sets onto the event; placement is separate. */
function applyEventChanges(event: Event, dto: UpdateEventDto): void {
  // `!== undefined`, not truthiness: 0 and false are real values here.
  if (dto.startTime !== undefined) event.start_time = new Date(dto.startTime);
  if (dto.endTime !== undefined) event.end_time = new Date(dto.endTime);
  if (dto.deepLinkSlug !== undefined) event.deep_link_slug = dto.deepLinkSlug;
  if (dto.posterUrl !== undefined) event.poster_url = dto.posterUrl;
  if (dto.allowTeams !== undefined) event.allow_teams = dto.allowTeams;
  if (dto.maxTeamSize !== undefined) event.max_team_size = dto.maxTeamSize;
  if (dto.title !== undefined) event.title = dto.title;
  if (dto.description !== undefined) event.description = dto.description;
  if (dto.capacity !== undefined) event.capacity = dto.capacity;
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
}

/** Whether an edit touches when or where the event happens. */
function placementChanged(dto: UpdateEventDto): boolean {
  return [
    dto.isOnline,
    dto.venueRoomId,
    dto.venue,
    dto.meetingLink,
    dto.startTime,
    dto.endTime,
  ].some((v) => v !== undefined);
}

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
    private usersService: UsersService,
    private venuesService: VenuesService,
    private inbox: InboxService,
    private integrations: IntegrationsService,
    private colleges: CollegesService,
    private fests: FestsService,
  ) {}
  /** Tells the host club's webhooks an event went live. */
  private emitPublished(e: Event) {
    const web = withoutTrailingSlash(process.env.FRONTEND_URL ?? '');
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
    checkNewEvent(dto);
    const startTime = new Date(dto.startTime);
    const endTime = new Date(dto.endTime);
    if (dto.deepLinkSlug) await this.checkSlug(dto.deepLinkSlug, null);

    const membership = await this.membershipRepo.findOne({
      where: {
        user: { id: userId },
        club: { id: dto.clubId },
        role: In(CORE_ROLES),
      },
      relations: ['club'],
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only the club’s leads and core team can create its events.',
      );
    }
    const club = membership.club;

    const placement = await this.resolvePlacement(
      dto,
      startTime,
      endTime,
      null,
      club.college_id,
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
      ...(await this.audienceFields(dto.audience, dto.audienceCollegeIds)),
      fest_id: dto.festId
        ? (await this.fests.assertCanAddEvent(dto.festId, club.id), dto.festId)
        : null,
      registration_form: validateForm(dto.registrationForm),
      requires_approval: dto.requiresApproval ?? false,
      price: dto.price,
      deep_link_slug: dto.deepLinkSlug,
      poster_url: dto.posterUrl,
      allow_teams: dto.allowTeams,
      max_team_size: dto.maxTeamSize,
      status: dto.status,
      club: { id: club.id },
      college_id: club.college_id,
      category: dto.categoryId ? { id: dto.categoryId } : undefined,
      allow_guest_registration: dto.allowGuestRegistration ?? false,
    });
    const saved = await this.eventsRepo.save(event);

    if (saved.status === EventStatus.PUBLISHED) this.emitPublished(saved);
    if (saved.status === EventStatus.PUBLISHED) {
      this.notifyClubFollowers(saved, club.name).catch((err) => {
        this.logger.error(
          { err, eventId: saved.id, clubId: saved.club_id },
          'Failed to notify club followers',
        );
      });
    }

    return saved;
  }

  /**
   * Published public events. For a signed-in student, only events they may
   * come to (their college's, ones open to it, and open-to-all ones).
   */
  async findAll(query: QueryEventsDto, viewerId?: string) {
    const { page = 1, limit = 20, category, club_id } = query;
    const viewerCollege = viewerId
      ? (await this.colleges.forUser(viewerId))?.id
      : undefined;

    const qb = this.eventsRepo
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.category', 'category')
      .leftJoinAndSelect('event.club', 'club')
      .leftJoin('club.college', 'college')
      .addSelect(COLLEGE_FIELDS.map((f) => `college.${f}`))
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
    if (query.college) {
      qb.andWhere('college.slug = :college', { college: query.college });
    }
    if (viewerCollege) qb.andWhere(attendableBy('event'), { viewerCollege });
    if (query.state)
      qb.andWhere('college.state ILIKE :state', { state: query.state });
    if (query.city)
      qb.andWhere('college.city ILIKE :city', { city: query.city });
    if (query.open === 'true') {
      qb.andWhere('event.audience = :open', { open: EventAudience.OPEN });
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
  async calendar(from: Date, to: Date, viewerId?: string, college?: string) {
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
      .leftJoin('club.college', 'college')
      .addSelect(COLLEGE_FIELDS.map((f) => `college.${f}`))
      .leftJoinAndSelect('e.category', 'category')
      .where('e.status = :published', { published: EventStatus.PUBLISHED })
      .andWhere('e.start_time < :to AND e.end_time > :from', { from, to })
      .orderBy('e.start_time', 'ASC')
      .take(500);
    if (college) qb.andWhere('college.slug = :college', { college });
    const viewerCollege = viewerId
      ? (await this.colleges.forUser(viewerId))?.id
      : undefined;
    if (viewerCollege) qb.andWhere(attendableBy('e'), { viewerCollege });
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
      college: e.club.college
        ? { slug: e.club.college.slug, short_name: e.club.college.short_name }
        : null,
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
    Omit<Event, 'fest'> & {
      can_manage: boolean;
      meeting_link_from: Date | null;
      cohosts: Array<{ id: string; name: string; logo_url: string | null }>;
      audience_colleges: Array<{
        id: string;
        slug: string;
        short_name: string;
        name: string;
      }>;
      can_attend: boolean | null;
      fest: ReturnType<typeof festRef> | null;
    }
  > {
    const event = await this.eventsRepo.findOne({
      where,
      relations: [
        'category',
        'club',
        'venue_room',
        'venue_room.building',
        'fest',
      ],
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
        (isOrganiser || (await isEventClubMember(manager, event, viewerId)))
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
      audience_colleges: await this.audienceColleges(event),
      // Whether the viewer may register; null when signed out.
      can_attend: viewerId ? await canAttend(manager, event, viewerId) : null,
      // A draft fest stays hidden from everyone but the organisers.
      fest:
        event.fest &&
        (event.fest.status === FestStatus.PUBLISHED || isOrganiser)
          ? festRef(event.fest)
          : null,
    };
  }

  /** The colleges an event is open to, for showing; empty means everyone. */
  private async audienceColleges(event: Event) {
    const ids = await audienceCollegeIds(this.eventsRepo.manager, event);
    if (!ids) return [];
    return (await Promise.all(ids.map((id) => this.colleges.profile(id)))).map(
      (c) => ({
        id: c.id,
        slug: c.slug,
        short_name: c.short_name,
        name: c.name,
      }),
    );
  }

  /** Who can come, checked: the listed colleges must exist. */
  private async audienceFields(
    audience: EventAudience | undefined,
    collegeIds: string[] | undefined,
  ): Promise<Pick<Event, 'audience' | 'audience_college_ids'>> {
    const chosen = audience ?? EventAudience.COLLEGE;
    if (chosen !== EventAudience.COLLEGES) {
      return { audience: chosen, audience_college_ids: [] };
    }
    const ids = [...new Set(collegeIds ?? [])];
    if (ids.length === 0) {
      throw new BadRequestException('Choose the colleges that can come.');
    }
    const found: Array<{ id: string }> = await this.eventsRepo.manager.query(
      `SELECT id FROM colleges WHERE id = ANY($1)`,
      [ids],
    );
    if (found.length !== ids.length) {
      throw new BadRequestException('One of those colleges is not on Mesh.');
    }
    return { audience: chosen, audience_college_ids: ids };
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
    collegeId: string,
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
      if (room.building?.college_id !== collegeId) {
        throw new BadRequestException('Pick a room at your own college.');
      }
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
    await this.checkEdit(event, dto);

    const wasPublished = event.status === EventStatus.PUBLISHED;
    const before = {
      start: event.start_time.getTime(),
      end: event.end_time.getTime(),
      venue: event.venue,
      online: event.is_online,
    };

    applyEventChanges(event, dto);
    if (dto.festId !== undefined) {
      if (dto.festId) {
        await this.fests.assertCanAddEvent(dto.festId, event.club_id);
      }
      event.fest_id = dto.festId ?? null;
    }
    if (dto.audience !== undefined || dto.audienceCollegeIds !== undefined) {
      Object.assign(
        event,
        await this.audienceFields(
          dto.audience ?? event.audience,
          dto.audienceCollegeIds ?? event.audience_college_ids,
        ),
      );
    }
    if (placementChanged(dto)) {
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
          event.start_time,
          event.end_time,
          event.id,
          event.college_id,
        ),
      );
    }

    const saved = await this.eventsRepo.save(event);

    // Registrants hear about changes to when and where it happens.
    const moved =
      before.start !== saved.start_time.getTime() ||
      before.end !== saved.end_time.getTime() ||
      before.venue !== saved.venue ||
      before.online !== saved.is_online;
    if (wasPublished && saved.status === EventStatus.PUBLISHED && moved) {
      void this.notifyRegistrantsOfChange(saved);
    }
    if (!wasPublished && saved.status === EventStatus.PUBLISHED) {
      this.emitPublished(saved);
      this.notifyClubFollowers(
        saved,
        event.club?.name ?? 'A club you follow',
      ).catch((err) =>
        this.logger.error(
          { err, eventId: saved.id },
          'Failed to notify club followers',
        ),
      );
    }
    return saved;
  }

  /** Everything an edit must satisfy before anything changes. */
  private async checkEdit(event: Event, dto: UpdateEventDto): Promise<void> {
    if (
      event.status === EventStatus.CANCELLED ||
      event.status === EventStatus.COMPLETED
    ) {
      throw new BadRequestException(
        `This event is ${event.status} and can no longer be edited.`,
      );
    }
    if (
      dto.endTime &&
      dto.startTime &&
      new Date(dto.endTime) <= new Date(dto.startTime)
    ) {
      throw new BadRequestException('endTime must be after startTime');
    }
    if (dto.status !== undefined && dto.status !== event.status) {
      const allowed = STATUS_TRANSITIONS[event.status];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Cannot transition from ${event.status} to ${dto.status}. ` +
            `Valid transitions: ${allowed.join(', ') || 'none'}`,
        );
      }
    }
    // Capacity can't drop below the seats already taken: tickets (used or
    // not) and UPI payments in progress all hold one (registered_count).
    if (dto.capacity !== undefined) {
      if (dto.capacity < 0) {
        throw new BadRequestException('capacity must be a non-negative number');
      }
      if (dto.capacity > 0 && dto.capacity < event.registered_count) {
        throw new BadRequestException(
          `${event.registered_count} seats are already taken, so capacity can't go below that.`,
        );
      }
    }
    if (dto.price !== undefined && dto.price < 0) {
      throw new BadRequestException('price must be a non-negative number');
    }
    if (dto.maxTeamSize !== undefined && dto.maxTeamSize < 0) {
      throw new BadRequestException('maxTeamSize must be non-negative');
    }
    if (dto.deepLinkSlug) {
      await this.checkSlug(dto.deepLinkSlug, event.deep_link_slug);
    }
  }

  /** A new link slug must be well formed and unused (ignoring case). */
  private async checkSlug(slug: string, current: string | null) {
    if (!/^[a-z0-9_-]+$/.test(slug)) {
      throw new BadRequestException(
        'deep_link_slug must contain only lowercase letters, numbers, underscores, and hyphens',
      );
    }
    if (slug.toLowerCase() === (current ?? '').toLowerCase()) return;
    const existing = await this.eventsRepo.findOne({
      where: { deep_link_slug: slug.toLowerCase(), deleted_at: IsNull() },
    });
    if (existing) {
      throw new BadRequestException(
        'This slug is already in use. Please choose a different one.',
      );
    }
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

  /** Followers of the club hear about a new event in their inbox. */
  private async notifyClubFollowers(
    event: Event,
    clubName: string,
  ): Promise<void> {
    const followerUserIds = await this.clubsService.getFollowerUserIds(
      event.club_id,
    );
    if (followerUserIds.length === 0) return;
    await this.inbox.notify(followerUserIds, {
      kind: 'club_new_event',
      title: `New from ${clubName}: ${event.title}`,
      link: `/events/${event.id}`,
    });
  }
}
