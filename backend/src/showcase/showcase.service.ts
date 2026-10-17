import {
  BadRequestException,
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
import { CollegesService } from '../colleges/colleges.service';
import { Achievement } from '../competitions/entities/achievement.entity';
import { cleanPage, DEFAULT_PAGE, type PageBlock } from './club-page';
import { AchievementDto, UpdateAchievementDto } from './dto/showcase.dto';

const LIST_LIMIT = 100;

/**
 * Showing what clubs and their people achieve: club pages built from
 * blocks, achievements on club, college and personal pages.
 */
@Injectable()
export class ShowcaseService {
  constructor(
    @InjectRepository(Club) private readonly clubs: Repository<Club>,
    @InjectRepository(ClubMembership)
    private readonly memberships: Repository<ClubMembership>,
    @InjectRepository(Achievement)
    private readonly achievements: Repository<Achievement>,
    private readonly colleges: CollegesService,
  ) {}

  // ── Club pages ──

  /**
   * A club's page, with what its self-filling blocks show. Hidden blocks are
   * left out unless the club's core team asks for the page to edit it.
   */
  async page(clubId: string, editorId?: string) {
    const club = await this.mustFindClub(clubId);
    const editing = editorId ? await this.isCore(clubId, editorId) : false;
    const blocks = (club.page ?? DEFAULT_PAGE).filter(
      (b) => editing || !b.hidden,
    );
    const has = (type: PageBlock['type']) =>
      blocks.some((b) => b.type === type);
    return {
      blocks,
      customised: !!club.page,
      can_edit: editing,
      team: has('team') ? await this.team(clubId) : undefined,
      achievements: has('achievements')
        ? await this.clubAchievements(clubId)
        : undefined,
    };
  }

  async savePage(clubId: string, userId: string, blocks: unknown[]) {
    await this.mustFindClub(clubId);
    await this.assertCore(clubId, userId);
    await this.clubs.update(clubId, { page: cleanPage(blocks) });
    return this.page(clubId, userId);
  }

  /** Leads and core team, for the team block. */
  private async team(clubId: string) {
    const rows = await this.memberships.find({
      where: { club_id: clubId, role: In(CORE_ROLES), deleted_at: IsNull() },
      relations: ['user'],
    });
    const order = (r: string) => (r === 'lead' ? 0 : 1);
    return rows
      .filter((m) => m.user)
      .sort((a, b) => order(a.role) - order(b.role))
      .map((m) => ({
        user_id: m.user_id,
        name: m.user.name,
        avatar_url: m.user.avatar_url ?? null,
        role: m.role,
        position: m.position,
      }));
  }

  // ── Achievements ──

  async clubAchievements(clubId: string) {
    const rows = await this.achievements.find({
      where: { club_id: clubId },
      order: { awarded_on: 'DESC', created_at: 'DESC' },
      take: LIST_LIMIT,
    });
    return this.views(rows);
  }

  async personAchievements(userId: string) {
    const rows = await this.achievements
      .createQueryBuilder('a')
      .where(':userId = ANY(a.user_ids)', { userId })
      .orderBy('a.awarded_on', 'DESC')
      .take(LIST_LIMIT)
      .getMany();
    return this.views(rows);
  }

  /**
   * A college's achievements: those of its clubs, and wins by its students
   * anywhere.
   */
  async collegeAchievements(slug: string) {
    const college = await this.colleges.bySlug(slug);
    if (!college) throw new NotFoundException('College not found');
    const rows = await this.achievements
      .createQueryBuilder('a')
      .leftJoin(Club, 'c', 'c.id = a.club_id')
      .where('c.college_id = :college', { college: college.id })
      .orWhere(
        `EXISTS (SELECT 1 FROM users u WHERE u.id = ANY(a.user_ids) AND u.college_id = :college)`,
      )
      .orderBy('a.awarded_on', 'DESC')
      .take(LIST_LIMIT)
      .getMany();
    return this.views(rows);
  }

  async add(clubId: string, userId: string, dto: AchievementDto) {
    await this.mustFindClub(clubId);
    await this.assertCore(clubId, userId);
    const people = await this.members(clubId, dto.user_ids ?? []);
    const saved = await this.achievements.save(
      this.achievements.create({
        club_id: clubId,
        title: dto.title.trim(),
        event_name: dto.event_name?.trim() || null,
        description: dto.description?.trim() || null,
        awarded_on: dto.awarded_on.slice(0, 10),
        rank: dto.rank ?? null,
        proof_url: dto.proof_url ?? null,
        user_ids: people,
        created_by: userId,
      }),
    );
    return (await this.views([saved]))[0];
  }

  /**
   * Changes an achievement. Wins from competitions on Mesh keep what the
   * organisers published; the club can only add words and proof.
   */
  async update(id: string, userId: string, dto: UpdateAchievementDto) {
    const a = await this.mustFindAchievement(id);
    if (!a.club_id) throw new ForbiddenException('Not on a club page.');
    await this.assertCore(a.club_id, userId);
    if (dto.description !== undefined)
      a.description = dto.description.trim() || null;
    if (dto.proof_url !== undefined) a.proof_url = dto.proof_url || null;
    if (!a.event_id) {
      if (dto.title !== undefined) a.title = dto.title.trim();
      if (dto.event_name !== undefined)
        a.event_name = dto.event_name.trim() || null;
      if (dto.awarded_on !== undefined)
        a.awarded_on = dto.awarded_on.slice(0, 10);
      if (dto.rank !== undefined) a.rank = dto.rank ?? null;
      if (dto.user_ids !== undefined)
        a.user_ids = await this.members(a.club_id, dto.user_ids);
    }
    return (await this.views([await this.achievements.save(a)]))[0];
  }

  /** Takes it off the club's page; one added by hand is deleted. */
  async remove(id: string, userId: string) {
    const a = await this.mustFindAchievement(id);
    if (!a.club_id) throw new ForbiddenException('Not on a club page.');
    await this.assertCore(a.club_id, userId);
    if (a.event_id) await this.achievements.update(id, { club_id: null });
    else await this.achievements.delete(id);
    return { removed: true };
  }

  /** Wins at competitions on Mesh by the club's members, not yet on its page. */
  async claimable(clubId: string, userId: string) {
    await this.assertCore(clubId, userId);
    const rows = await this.achievements
      .createQueryBuilder('a')
      .where('a.club_id IS NULL AND a.event_id IS NOT NULL')
      .andWhere(
        `a.user_ids && ARRAY(SELECT m.user_id FROM club_memberships m WHERE m.club_id = :clubId AND m.deleted_at IS NULL)`,
        { clubId },
      )
      .orderBy('a.awarded_on', 'DESC')
      .take(LIST_LIMIT)
      .getMany();
    return this.views(rows);
  }

  /** Puts a member's competition win on the club's page. */
  async credit(id: string, clubId: string, userId: string) {
    await this.assertCore(clubId, userId);
    const a = await this.mustFindAchievement(id);
    if (a.club_id) {
      throw new BadRequestException('It is already on a club page.');
    }
    const theirs = await this.memberships.exists({
      where: { club_id: clubId, user_id: In(a.user_ids), deleted_at: IsNull() },
    });
    if (!a.event_id || !theirs) {
      throw new ForbiddenException('Only wins by your members can be added.');
    }
    a.club_id = clubId;
    return (await this.views([await this.achievements.save(a)]))[0];
  }

  // ── helpers ──

  /** Achievements with the names people read instead of ids. */
  private async views(rows: Achievement[]) {
    if (rows.length === 0) return [];
    const ids = (pick: (a: Achievement) => (string | null)[]) => [
      ...new Set(rows.flatMap(pick).filter((x): x is string => !!x)),
    ];
    const db = this.achievements.manager;
    const [people, events, clubs] = await Promise.all([
      db.query<Array<{ id: string; name: string; avatar_url: string | null }>>(
        `SELECT id, name, avatar_url FROM users WHERE id = ANY($1)`,
        [ids((a) => a.user_ids)],
      ),
      db.query<Array<{ id: string; title: string }>>(
        `SELECT id, title FROM events WHERE id = ANY($1)`,
        [ids((a) => [a.event_id])],
      ),
      db.query<Array<{ id: string; name: string }>>(
        `SELECT id, name FROM clubs WHERE id = ANY($1)`,
        [ids((a) => [a.club_id, a.awarded_by_club_id])],
      ),
    ]);
    const find = <T extends { id: string }>(list: T[], id: string | null) =>
      list.find((x) => x.id === id) ?? null;
    return rows.map((a) => ({
      id: a.id,
      title: a.title,
      rank: a.rank,
      description: a.description,
      proof_url: a.proof_url,
      awarded_on: a.awarded_on,
      event: find(events, a.event_id),
      event_name: a.event_name ?? find(events, a.event_id)?.title ?? null,
      club: find(clubs, a.club_id),
      awarded_by: find(clubs, a.awarded_by_club_id),
      from_competition: !!a.event_id,
      people: a.user_ids
        .map((id) => find(people, id))
        .filter((p): p is NonNullable<typeof p> => !!p),
    }));
  }

  /** Keeps only people who are members of the club; others are refused. */
  private async members(clubId: string, userIds: string[]) {
    const unique = [...new Set(userIds)];
    if (unique.length === 0) return [];
    const found = await this.memberships.find({
      where: { club_id: clubId, user_id: In(unique), deleted_at: IsNull() },
      select: { user_id: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException('Only club members can be named.');
    }
    return unique;
  }

  private async mustFindClub(clubId: string) {
    const club = await this.clubs.findOneBy({ id: clubId });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  private async mustFindAchievement(id: string) {
    const a = await this.achievements.findOneBy({ id });
    if (!a) throw new NotFoundException('Achievement not found');
    return a;
  }

  private isCore(clubId: string, userId: string) {
    return this.memberships.exists({
      where: {
        club_id: clubId,
        user_id: userId,
        role: In(CORE_ROLES),
        deleted_at: IsNull(),
      },
    });
  }

  private async assertCore(clubId: string, userId: string) {
    if (!(await this.isCore(clubId, userId))) {
      throw new ForbiddenException(
        "Only the club's leads and core team can do this.",
      );
    }
  }
}
