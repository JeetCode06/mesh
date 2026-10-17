import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';
import {
  Event,
  EventStatus,
  EventVisibility,
} from '../events/entities/event.entity';
import { InboxService } from '../inbox/inbox.service';
import { CreateFestDto, UpdateFestDto } from './dto/fest.dto';
import { FestClub } from './entities/fest-club.entity';
import { Fest, FestStatus } from './entities/fest.entity';

/**
 * Fests: one club hosts, partner clubs (from any college) join, and each
 * club adds its own events. Every event keeps its own registration rules.
 */
@Injectable()
export class FestsService {
  constructor(
    @InjectRepository(Fest) private readonly fests: Repository<Fest>,
    @InjectRepository(FestClub) private readonly partners: Repository<FestClub>,
    @InjectRepository(Club) private readonly clubs: Repository<Club>,
    @InjectRepository(ClubMembership)
    private readonly memberships: Repository<ClubMembership>,
    @InjectRepository(Event) private readonly events: Repository<Event>,
    private readonly inbox: InboxService,
  ) {}

  async create(dto: CreateFestDto, userId: string) {
    await this.assertCore(
      dto.clubId,
      userId,
      'Only the club’s leads and core team can start a fest.',
    );
    const club = await this.clubs.findOne({ where: { id: dto.clubId } });
    if (!club) throw new NotFoundException('Club not found');
    assertDates(dto.startsOn, dto.endsOn);
    const fest = await this.fests.save(
      this.fests.create({
        college_id: club.college_id,
        host_club_id: club.id,
        name: dto.name.trim(),
        tagline: dto.tagline?.trim() || null,
        description: dto.description?.trim() || null,
        starts_on: dto.startsOn.slice(0, 10),
        ends_on: dto.endsOn.slice(0, 10),
        banner_url: dto.bannerUrl ?? null,
        status: dto.status ?? FestStatus.DRAFT,
        created_by: userId,
      }),
    );
    return this.findOne(fest.id, userId);
  }

  async update(id: string, dto: UpdateFestDto, userId: string) {
    const fest = await this.mustExist(id);
    await this.assertCore(
      fest.host_club_id,
      userId,
      'Only the host club’s leads and core team can change the fest.',
    );
    if (dto.name !== undefined) fest.name = dto.name.trim();
    if (dto.tagline !== undefined) fest.tagline = dto.tagline.trim() || null;
    if (dto.description !== undefined) {
      fest.description = dto.description.trim() || null;
    }
    if (dto.startsOn !== undefined) fest.starts_on = dto.startsOn.slice(0, 10);
    if (dto.endsOn !== undefined) fest.ends_on = dto.endsOn.slice(0, 10);
    assertDates(fest.starts_on, fest.ends_on);
    if (dto.bannerUrl !== undefined) fest.banner_url = dto.bannerUrl || null;
    if (dto.status !== undefined) fest.status = dto.status;
    await this.fests.save(fest);
    return this.findOne(id, userId);
  }

  /** Published fests, soonest first; `college` (a slug) narrows them. */
  async list(q: { college?: string; past?: boolean }) {
    const qb = this.fests
      .createQueryBuilder('f')
      .innerJoinAndSelect('f.host_club', 'club')
      .leftJoin('club.college', 'college')
      .addSelect(['college.slug', 'college.short_name', 'college.name'])
      .where('f.status = :published', { published: FestStatus.PUBLISHED })
      .orderBy('f.starts_on', q.past ? 'DESC' : 'ASC')
      .take(50);
    qb.andWhere(
      q.past ? 'f.ends_on < CURRENT_DATE' : 'f.ends_on >= CURRENT_DATE',
    );
    if (q.college)
      qb.andWhere('college.slug = :college', { college: q.college });
    const rows = await qb.getMany();
    return rows.map((f) => ({
      ...summary(f),
      host: { id: f.host_club.id, name: f.host_club.name },
      college: f.host_club.college
        ? {
            slug: f.host_club.college.slug,
            short_name: f.host_club.college.short_name,
          }
        : null,
    }));
  }

  /**
   * A fest with its clubs and events. Drafts only for its organisers.
   * Events listed are the ones anyone could see (published and public).
   */
  async findOne(id: string, viewerId?: string) {
    const fest = await this.fests.findOne({
      where: { id },
      relations: ['host_club', 'host_club.college'],
    });
    if (!fest) throw new NotFoundException('Fest not found');
    const myCore = viewerId ? await this.coreClubIds(viewerId) : [];
    const canManage = myCore.includes(fest.host_club_id);
    if (fest.status !== FestStatus.PUBLISHED && !canManage) {
      throw new NotFoundException('Fest not found');
    }
    const partners = await this.partners.find({
      where: { fest_id: id },
      relations: ['club', 'club.college'],
      order: { created_at: 'ASC' },
    });
    const visiblePartners = partners.filter(
      (p) =>
        p.club &&
        (p.status === 'accepted' || canManage || myCore.includes(p.club_id)),
    );
    const events = await this.events.find({
      where: {
        fest_id: id,
        status: In([EventStatus.PUBLISHED, EventStatus.COMPLETED]),
        visibility: EventVisibility.PUBLIC,
      },
      relations: ['club'],
      order: { start_time: 'ASC' },
    });
    const college = fest.host_club.college;
    return {
      ...summary(fest),
      host: { id: fest.host_club.id, name: fest.host_club.name },
      college: college
        ? {
            slug: college.slug,
            short_name: college.short_name,
            name: college.name,
          }
        : null,
      partners: visiblePartners.map((p) => ({
        club: {
          id: p.club.id,
          name: p.club.name,
          college: p.club.college
            ? {
                slug: p.club.college.slug,
                short_name: p.club.college.short_name,
              }
            : null,
        },
        status: p.status,
        mine: myCore.includes(p.club_id),
      })),
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        start_time: e.start_time,
        end_time: e.end_time,
        venue: e.is_online ? null : e.venue,
        is_online: e.is_online,
        audience: e.audience,
        poster_url: e.poster_url,
        club: e.club ? { id: e.club.id, name: e.club.name } : null,
      })),
      can_manage: canManage,
      /** Clubs where the viewer is core team that may add events to it. */
      can_add_events:
        canManage ||
        visiblePartners.some(
          (p) => p.status === 'accepted' && myCore.includes(p.club_id),
        ),
    };
  }

  /** The fests a club may add its events to: ones it hosts or partners in. */
  async forClub(clubId: string, userId: string) {
    await this.assertCore(
      clubId,
      userId,
      'Only the club’s core team can see this.',
    );
    const partnerOf = await this.partners.find({
      where: { club_id: clubId, status: 'accepted' },
      select: { fest_id: true },
    });
    const rows = await this.fests.find({
      where: [
        { host_club_id: clubId },
        ...(partnerOf.length
          ? [{ id: In(partnerOf.map((p) => p.fest_id)) }]
          : []),
      ],
      order: { starts_on: 'DESC' },
      take: 50,
    });
    return rows.map(summary);
  }

  async invite(festId: string, clubId: string, userId: string) {
    const fest = await this.mustExist(festId);
    await this.assertCore(
      fest.host_club_id,
      userId,
      'Only the host club’s core team can invite partners.',
    );
    if (clubId === fest.host_club_id) {
      throw new BadRequestException('That club is hosting.');
    }
    const club = await this.clubs.findOne({ where: { id: clubId } });
    if (!club) throw new NotFoundException('Club not found');
    if (
      await this.partners.exists({
        where: { fest_id: festId, club_id: clubId },
      })
    ) {
      throw new ConflictException('They are already invited.');
    }
    await this.partners.save(
      this.partners.create({
        fest_id: festId,
        club_id: clubId,
        invited_by: userId,
      }),
    );
    void this.inbox.notify(await this.coreOf(clubId), {
      kind: 'fest_invite',
      title: `${club.name} is invited to be part of ${fest.name}`,
      body: 'Accept to add your events to the fest.',
      link: `/fests/${festId}`,
    });
    return this.findOne(festId, userId);
  }

  async accept(festId: string, clubId: string, userId: string) {
    const row = await this.partners.findOne({
      where: { fest_id: festId, club_id: clubId },
    });
    if (!row) throw new NotFoundException('No invitation for that club.');
    await this.assertCore(
      clubId,
      userId,
      'Only that club’s core team can accept.',
    );
    if (row.status !== 'accepted') {
      row.status = 'accepted';
      await this.partners.save(row);
      const fest = await this.mustExist(festId);
      const club = await this.clubs.findOne({ where: { id: clubId } });
      void this.inbox.notify(await this.coreOf(fest.host_club_id), {
        kind: 'fest_partner',
        title: `${club?.name ?? 'A club'} joined ${fest.name}`,
        link: `/fests/${festId}`,
      });
    }
    return this.findOne(festId, userId);
  }

  /**
   * The host removes a partner, or a partner declines or leaves. Their
   * events stay, but leave the fest.
   */
  async removePartner(festId: string, clubId: string, userId: string) {
    const fest = await this.mustExist(festId);
    const mine = await this.coreClubIds(userId);
    if (!mine.includes(fest.host_club_id) && !mine.includes(clubId)) {
      throw new ForbiddenException(
        'Only the host or that club’s core team can do this.',
      );
    }
    await this.partners.delete({ fest_id: festId, club_id: clubId });
    await this.events.update(
      { fest_id: festId, club_id: clubId },
      { fest_id: null },
    );
    return this.findOne(festId, userId);
  }

  /**
   * Whether an event of `clubId` may be part of `festId`: the club hosts the
   * fest or has accepted to be a partner.
   */
  async assertCanAddEvent(festId: string, clubId: string) {
    const fest = await this.mustExist(festId);
    if (fest.host_club_id === clubId) return;
    const ok = await this.partners.exists({
      where: { fest_id: festId, club_id: clubId, status: 'accepted' },
    });
    if (!ok) {
      throw new ForbiddenException(
        'Only the host and partner clubs can add events to this fest.',
      );
    }
  }

  // ── helpers ──

  private async mustExist(id: string): Promise<Fest> {
    const fest = await this.fests.findOne({ where: { id } });
    if (!fest) throw new NotFoundException('Fest not found');
    return fest;
  }

  private async coreClubIds(userId: string): Promise<string[]> {
    const rows = await this.memberships.find({
      where: { user_id: userId, role: In(CORE_ROLES), deleted_at: IsNull() },
      select: { club_id: true },
    });
    return rows.map((r) => r.club_id);
  }

  private async coreOf(clubId: string): Promise<string[]> {
    const rows = await this.memberships.find({
      where: { club_id: clubId, role: In(CORE_ROLES), deleted_at: IsNull() },
      select: { user_id: true },
    });
    return rows.map((r) => r.user_id);
  }

  private async assertCore(clubId: string, userId: string, message: string) {
    const ok = await this.memberships.exists({
      where: {
        club_id: clubId,
        user_id: userId,
        role: In(CORE_ROLES),
        deleted_at: IsNull(),
      },
    });
    if (!ok) throw new ForbiddenException(message);
  }
}

function summary(f: Fest) {
  return {
    id: f.id,
    name: f.name,
    tagline: f.tagline,
    description: f.description,
    starts_on: f.starts_on,
    ends_on: f.ends_on,
    banner_url: f.banner_url,
    status: f.status,
    host_club_id: f.host_club_id,
  };
}

function assertDates(startsOn: string, endsOn: string) {
  if (endsOn.slice(0, 10) < startsOn.slice(0, 10)) {
    throw new BadRequestException(
      'The fest must end on or after its first day.',
    );
  }
}
