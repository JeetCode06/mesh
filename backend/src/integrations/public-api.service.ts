import { withoutTrailingSlash } from '../common/utils/url';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import {
  Event,
  EventStatus,
  EventVisibility,
} from '../events/entities/event.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { College } from '../colleges/entities/college.entity';

const web = () => withoutTrailingSlash(process.env.FRONTEND_URL ?? '');

/** An event as anyone may see it: no meeting link, no registrants. */
function publicEvent(e: Event) {
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    start_time: e.start_time,
    end_time: e.end_time,
    is_online: e.is_online,
    venue: e.is_online ? null : e.venue,
    price: Number(e.price),
    capacity: e.capacity || null,
    registered: e.registered_count,
    poster_url: e.poster_url,
    status: e.status,
    visibility: e.visibility,
    category: e.category ? e.category.name : null,
    club: e.club ? { id: e.club.id, name: e.club.name } : { id: e.club_id },
    college: publicCollege(e.club?.college),
    // 'college' (its own), 'colleges' (some), or 'open' (anyone on Mesh).
    audience: e.audience,
    url: web() ? `${web()}/events/${e.id}` : null,
  };
}

function publicCollege(c: College | undefined | null) {
  return c ? { slug: c.slug, short_name: c.short_name, name: c.name } : null;
}

function publicClub(c: Club) {
  const s = c.settings ?? {};
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    logo_url: c.logo_url,
    verified: c.is_verified,
    tagline: s.tagline ?? null,
    links: s.links ?? [],
    college: publicCollege(c.college),
    url: web() ? `${web()}/clubs/${c.id}` : null,
  };
}

/**
 * Read-only data for clubs' own sites and tools. The open part lists what
 * anyone could see on Mesh; a club key adds that club's own records.
 */
@Injectable()
export class PublicApiService {
  constructor(
    @InjectRepository(Event) private readonly eventRepo: Repository<Event>,
    @InjectRepository(Club) private readonly clubRepo: Repository<Club>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,
  ) {}

  // ── Open ──

  async events(q: {
    from?: string;
    to?: string;
    club_id?: string;
    college?: string;
    state?: string;
    open?: string;
    limit?: number;
  }) {
    const qb = this.eventRepo
      .createQueryBuilder('e')
      .leftJoinAndSelect('e.club', 'club')
      .leftJoinAndSelect('club.college', 'college')
      .leftJoinAndSelect('e.category', 'category')
      .where('e.status = :published', { published: EventStatus.PUBLISHED })
      .andWhere('e.visibility = :public', { public: EventVisibility.PUBLIC })
      .andWhere('e.end_time >= :from', {
        from: q.from ? new Date(q.from) : new Date(),
      })
      .orderBy('e.start_time', 'ASC')
      .take(Math.min(Math.max(q.limit ?? 50, 1), 200));
    if (q.to) qb.andWhere('e.start_time <= :to', { to: new Date(q.to) });
    if (q.college)
      qb.andWhere('college.slug = :college', { college: q.college });
    if (q.state) qb.andWhere('college.state ILIKE :state', { state: q.state });
    if (q.open === 'true') qb.andWhere(`e.audience = 'open'`);
    if (q.club_id) {
      qb.andWhere(
        `(e.club_id = :club OR e.id IN (SELECT c.event_id FROM event_cohosts c WHERE c.club_id = :club AND c.status = 'accepted'))`,
        { club: q.club_id },
      );
    }
    return (await qb.getMany()).map(publicEvent);
  }

  /** Public and unlisted (link-only) published events can be fetched by id. */
  async event(id: string) {
    const e = await this.eventRepo.findOne({
      where: {
        id,
        status: Not(EventStatus.DRAFT),
        visibility: In([EventVisibility.PUBLIC, EventVisibility.LINK]),
      },
      relations: ['club', 'club.college', 'category'],
    });
    if (!e) throw new NotFoundException('Event not found');
    return publicEvent(e);
  }

  async clubs(college?: string) {
    const clubs = await this.clubRepo.find({
      where: college ? { college: { slug: college } } : {},
      relations: ['college'],
      order: { name: 'ASC' },
      take: 500,
    });
    return clubs.map(publicClub);
  }

  async club(id: string) {
    const c = await this.clubRepo.findOne({
      where: { id },
      relations: ['college'],
    });
    if (!c) throw new NotFoundException('Club not found');
    return {
      ...publicClub(c),
      upcoming_events: await this.events({ club_id: id, limit: 20 }),
    };
  }

  // ── With a club key ──

  async whoami(clubId: string, scopes: string[]) {
    const c = await this.clubRepo.findOne({ where: { id: clubId } });
    if (!c) throw new NotFoundException('Club not found');
    return { club: publicClub(c), scopes };
  }

  /** Every event the club hosts except drafts, members-only and unlisted included. */
  async clubEvents(clubId: string) {
    const events = await this.eventRepo.find({
      where: { club_id: clubId, status: Not(EventStatus.DRAFT) },
      relations: ['club', 'category'],
      order: { start_time: 'DESC' },
      take: 500,
    });
    return events.map(publicEvent);
  }

  async registrations(clubId: string, eventId: string) {
    const e = await this.eventRepo.findOne({
      where: { id: eventId, club_id: clubId },
    });
    if (!e) throw new NotFoundException('Your club has no such event.');
    const rows = await this.registrationRepo.find({
      where: {
        event_id: eventId,
        status: Not(In([RegistrationStatus.CANCELLED])),
      },
      relations: ['user'],
      order: { registered_at: 'ASC' },
    });
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      registered_at: r.registered_at,
      checked_in_at: r.checked_in_at,
      team_id: r.team_id,
      answers: r.answers,
      attendee: r.user
        ? {
            name: r.user.name,
            email: r.user.email,
            roll_number: r.user.roll_number,
            department: r.user.department,
          }
        : null,
    }));
  }

  async members(clubId: string) {
    const rows = await this.membershipRepo.find({
      where: { club_id: clubId, deleted_at: IsNull() },
      relations: ['user'],
      order: { joined_at: 'ASC' },
    });
    return rows
      .filter((m) => m.user)
      .map((m) => ({
        name: m.user.name,
        role: m.role,
        position: m.position,
        department: m.user.department,
        batch_year: m.user.batch_year,
        joined_at: m.joined_at,
      }));
  }
}
