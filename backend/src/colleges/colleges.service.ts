import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { In, IsNull, Repository } from 'typeorm';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { Category } from '../categories/entities/category.entity';
import { VenueBuilding, VenueRoom } from '../venues/entities/venue.entity';
import { College } from './entities/college.entity';
import { CollegeDomain } from './entities/college-domain.entity';
import { CollegeConfig } from './college-config.schema';
import { CollegeConfigError, parseCollegeConfig } from './college-import';
import { settingsOf } from './college-settings';
import { NewCollegeDto } from './dto/new-college.dto';
import { UpdateCollegeDto } from './dto/update-college.dto';

/**
 * A college as the rest of Mesh needs it. The field names match the college
 * config file, so code written for one college reads the same for many.
 */
export interface CollegeProfile {
  id: string;
  slug: string;
  name: string;
  short_name: string;
  timezone: string;
  is_verified: boolean;
  email_domains: string[];
  roll_number_pattern: string | null;
  programmes: Record<string, string>;
  departments: Record<string, string>;
  paperwork_kits: CollegeConfig['paperwork_kits'];
  activity_points: CollegeConfig['activity_points'] | null;
}

/** Kinds of event every college starts with; config files can add more. */
const SHARED_CATEGORIES = [
  'Technical',
  'Cultural',
  'Sports',
  'Workshop',
  'Talk',
  'Competition',
  'Social Service',
  'Other',
];

/**
 * The colleges on this Mesh. Answers "which college" for an email, a user,
 * a club or an event, and imports college config files.
 *
 * If COLLEGE_CONFIG names a file, that college is imported on every boot, so
 * a single-college deployment works as before.
 */
@Injectable()
export class CollegesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CollegesService.name);
  private readonly cache = new Map<string, CollegeProfile>();
  private _bootCollegeId: string | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(College)
    private readonly colleges: Repository<College>,
    @InjectRepository(CollegeDomain)
    private readonly domains: Repository<CollegeDomain>,
    @InjectRepository(ActivityPointRule)
    private readonly rules: Repository<ActivityPointRule>,
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(VenueBuilding)
    private readonly buildings: Repository<VenueBuilding>,
    @InjectRepository(VenueRoom)
    private readonly rooms: Repository<VenueRoom>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.ensureSharedCategories(SHARED_CATEGORIES);
    const path = this.configService.get<string>('COLLEGE_CONFIG');
    if (!path) return;
    let source: string;
    try {
      source = readFileSync(resolve(path), 'utf8');
    } catch {
      throw new CollegeConfigError(
        `Cannot read the college config at ${resolve(path)} (COLLEGE_CONFIG)`,
      );
    }
    const college = await this.importConfig(parseCollegeConfig(source));
    this._bootCollegeId = college.id;
  }

  /** The college COLLEGE_CONFIG set up, if any. Used for demo data. */
  get bootCollegeId(): string | null {
    return this._bootCollegeId;
  }

  /** A college's profile. Cached; changes through this service refresh it. */
  async profile(collegeId: string): Promise<CollegeProfile> {
    const cached = this.cache.get(collegeId);
    if (cached) return cached;
    const college = await this.colleges.findOne({
      where: { id: collegeId },
      relations: ['domains'],
    });
    if (!college) throw new NotFoundException('College not found');
    const profile = toProfile(college);
    this.cache.set(collegeId, profile);
    return profile;
  }

  /** The college a club belongs to. */
  async forClub(clubId: string): Promise<CollegeProfile> {
    const rows: Array<{ college_id: string }> = await this.colleges.query(
      `SELECT college_id FROM clubs WHERE id = $1`,
      [clubId],
    );
    if (!rows[0]) throw new NotFoundException('Club not found');
    return this.profile(rows[0].college_id);
  }

  /** A user's college; null for guests, who don't belong to one. */
  async forUser(userId: string): Promise<CollegeProfile | null> {
    const rows: Array<{ college_id: string | null }> =
      await this.colleges.query(`SELECT college_id FROM users WHERE id = $1`, [
        userId,
      ]);
    return rows[0]?.college_id ? this.profile(rows[0].college_id) : null;
  }

  /** The college an email address belongs to, by its domain. */
  async forEmail(email: string): Promise<CollegeProfile | null> {
    const domain = email.split('@').pop()?.trim().toLowerCase();
    if (!domain) return null;
    const row = await this.domains.findOne({ where: { domain } });
    return row ? this.profile(row.college_id) : null;
  }

  /**
   * Adds a college for an email domain on a student's word. It starts
   * unverified; operators confirm it. If the domain was claimed meanwhile,
   * that college is returned instead.
   */
  async addForDomain(
    domain: string,
    details: NewCollegeDto,
    createdBy: string | null,
  ): Promise<CollegeProfile> {
    const taken = await this.domains.findOne({ where: { domain } });
    if (taken) return this.profile(taken.college_id);
    // A ceiling on new colleges a day, so a flood of made-up ones can't
    // swamp the operators who check them.
    const limit = Number(
      this.configService.get<string>('MAX_NEW_COLLEGES_PER_DAY') ?? 50,
    );
    const today = await this.colleges
      .createQueryBuilder('c')
      .where(`c.created_at > now() - interval '1 day'`)
      .getCount();
    if (today >= limit) {
      throw new HttpException(
        'Mesh has taken in a lot of new colleges today. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const college = await this.colleges.save(
      this.colleges.create({
        name: details.name.trim(),
        short_name: details.short_name.trim(),
        city: details.city.trim(),
        state: details.state.trim(),
        slug: await this.freeSlug(details.short_name),
        domain_suffix: domain,
        is_verified: false,
        settings: {},
        created_by: createdBy,
      }),
    );
    try {
      await this.domains.insert({ domain, college_id: college.id });
    } catch {
      // Someone added the same domain at the same moment; theirs stands.
      await this.colleges.delete(college.id);
      const winner = await this.domains.findOneOrFail({ where: { domain } });
      return this.profile(winner.college_id);
    }
    this.logger.log(`A student added "${college.name}" (${domain})`);
    return this.profile(college.id);
  }

  /** Records who added a college, if nobody is recorded yet. */
  async setCreatorIfUnset(collegeId: string, userId: string): Promise<void> {
    await this.colleges.update(
      { id: collegeId, created_by: IsNull() },
      { created_by: userId },
    );
  }

  /** Colleges for operators to look over: unverified first, newest first. */
  async listForReview() {
    const rows: Array<
      College & { student_count: string; club_count: string; domains: string }
    > = await this.colleges.query(`
      SELECT c.*,
        (SELECT count(*) FROM users u WHERE u.college_id = c.id) AS student_count,
        (SELECT count(*) FROM clubs k WHERE k.college_id = c.id AND k.deleted_at IS NULL) AS club_count,
        (SELECT string_agg(d.domain, ', ') FROM college_domains d WHERE d.college_id = c.id) AS domains
      FROM colleges c
      ORDER BY c.is_verified ASC, c.created_at DESC
      LIMIT 200`);
    return rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      short_name: c.short_name,
      city: c.city,
      state: c.state,
      domains: c.domains ?? '',
      is_verified: c.is_verified,
      students: Number(c.student_count),
      clubs: Number(c.club_count),
      created_at: c.created_at,
    }));
  }

  async setVerified(collegeId: string, verified: boolean) {
    await this.mustExist(collegeId);
    await this.colleges.update(collegeId, { is_verified: verified });
    this.cache.delete(collegeId);
    return this.profile(collegeId);
  }

  /**
   * Fixes a college's name or place. Operators can always; the student who
   * added it can until it's verified.
   */
  async updateDetails(
    collegeId: string,
    dto: UpdateCollegeDto,
    by: { userId: string; isOperator: boolean },
  ) {
    const college = await this.mustExist(collegeId);
    const isAdder = college.created_by === by.userId && !college.is_verified;
    if (!by.isOperator && !isAdder) {
      throw new ForbiddenException(
        'Only the student who added this college can change it, until it is verified.',
      );
    }
    const changes: Partial<College> = {};
    if (dto.name !== undefined) changes.name = dto.name.trim();
    if (dto.short_name !== undefined)
      changes.short_name = dto.short_name.trim();
    if (dto.city !== undefined) changes.city = dto.city.trim();
    if (dto.state !== undefined) changes.state = dto.state.trim();
    if (Object.keys(changes).length) {
      await this.colleges.update(collegeId, changes);
    }
    this.cache.delete(collegeId);
    return this.profile(collegeId);
  }

  private async mustExist(collegeId: string): Promise<College> {
    const college = await this.colleges.findOneBy({ id: collegeId });
    if (!college) throw new NotFoundException('College not found');
    return college;
  }

  async bySlug(slug: string): Promise<College | null> {
    return this.colleges.findOne({
      where: { slug: slug.toLowerCase() },
      relations: ['domains'],
    });
  }

  /**
   * Creates or updates a college from a config file, with its venues,
   * activity-point rules and event categories. The college is found by any
   * of its domains; venues and rules dropped from the file are soft-deleted
   * so history that refers to them stays.
   */
  async importConfig(config: CollegeConfig): Promise<College> {
    const existing = await this.domains.findOne({
      where: { domain: In(config.email_domains) },
    });
    const fields: Partial<College> = {
      name: config.name,
      short_name: config.short_name,
      location: config.location ?? null,
      timezone: config.timezone,
      domain_suffix: config.email_domains[0],
      logo_url: config.branding.logo_url ?? null,
      primary_color: config.branding.primary_color ?? null,
      email_from_name: config.branding.email_from_name ?? null,
      roll_number_pattern: config.roll_number_pattern ?? null,
      settings: {
        programmes: config.programmes,
        departments: config.departments,
        paperwork_kits: config.paperwork_kits,
        ...(config.activity_points
          ? { activity_points: config.activity_points }
          : {}),
      },
      // Whoever runs the server set it up.
      is_verified: true,
    };

    let college: College;
    if (existing) {
      await this.colleges.update(existing.college_id, fields);
      college = (await this.colleges.findOneBy({ id: existing.college_id }))!;
    } else {
      college = await this.colleges.save(
        this.colleges.create({
          ...fields,
          slug: await this.freeSlug(config.short_name),
        }),
      );
      this.logger.log(`Added college "${config.name}"`);
    }
    for (const domain of config.email_domains) {
      await this.domains.upsert({ domain, college_id: college.id }, ['domain']);
    }

    await this.ensureSharedCategories(config.event_categories);
    await this.syncVenues(college.id, config.venues);
    await this.syncRules(college.id, config.activity_points?.rules ?? []);
    this.cache.delete(college.id);
    return college;
  }

  /** A slug not yet taken, based on `wanted` ("NITC" → "nitc", "nitc-2"). */
  async freeSlug(wanted: string): Promise<string> {
    const base =
      wanted
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'college';
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!(await this.colleges.exists({ where: { slug } }))) return slug;
    }
  }

  /** Adds shared categories that are missing; never removes any. */
  private async ensureSharedCategories(names: string[]): Promise<void> {
    if (names.length === 0) return;
    const existing = await this.categories.find({
      where: { college_id: IsNull() },
      withDeleted: true,
    });
    const have = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
    for (const name of names) {
      const row = have.get(name.toLowerCase());
      if (!row) {
        await this.categories.save(
          this.categories.create({ name, college_id: null }),
        );
      } else if (row.deleted_at) {
        await this.categories.restore(row.id);
      }
    }
  }

  private async syncVenues(
    collegeId: string,
    venues: CollegeConfig['venues'],
  ): Promise<void> {
    const buildings = await this.buildings.find({
      where: { college_id: collegeId },
      withDeleted: true,
    });
    const rooms = buildings.length
      ? await this.rooms.find({
          where: { building_id: In(buildings.map((b) => b.id)) },
          withDeleted: true,
        })
      : [];
    const keepBuildings = new Set<string>();
    const keepRooms = new Set<string>();

    for (const b of venues) {
      let building = buildings.find((x) => x.name === b.building);
      if (!building) {
        building = await this.buildings.save(
          this.buildings.create({ name: b.building, college_id: collegeId }),
        );
      } else if (building.deleted_at) {
        await this.buildings.restore(building.id);
      }
      keepBuildings.add(building.id);
      for (const r of b.rooms) {
        const room = rooms.find(
          (x) => x.building_id === building.id && x.name === r.name,
        );
        if (room) {
          await this.rooms.update(room.id, {
            capacity: r.capacity ?? null,
            deleted_at: null,
          });
          keepRooms.add(room.id);
        } else {
          const saved = await this.rooms.save(
            this.rooms.create({
              building_id: building.id,
              name: r.name,
              capacity: r.capacity ?? null,
            }),
          );
          keepRooms.add(saved.id);
        }
      }
    }

    const staleRooms = rooms.filter(
      (r) => !keepRooms.has(r.id) && !r.deleted_at,
    );
    if (staleRooms.length) {
      await this.rooms.softDelete(staleRooms.map((r) => r.id));
    }
    const staleBuildings = buildings.filter(
      (b) => !keepBuildings.has(b.id) && !b.deleted_at,
    );
    if (staleBuildings.length) {
      await this.buildings.softDelete(staleBuildings.map((b) => b.id));
    }
  }

  private async syncRules(
    collegeId: string,
    wanted: NonNullable<CollegeConfig['activity_points']>['rules'],
  ): Promise<void> {
    const existing = await this.rules.find({
      where: { college_id: collegeId },
      withDeleted: true,
    });
    const byType = new Map(existing.map((r) => [r.activity_type, r]));
    for (const rule of wanted) {
      const fields = {
        label: rule.label,
        category: rule.category,
        points: rule.points,
        max_points: rule.max_points ?? null,
        description: rule.description ?? null,
      };
      const row = byType.get(rule.activity_type);
      if (row) {
        await this.rules.update(row.id, { ...fields, deleted_at: null });
      } else {
        await this.rules.save(
          this.rules.create({
            activity_type: rule.activity_type,
            college_id: collegeId,
            ...fields,
          }),
        );
      }
    }
    const keep = new Set(wanted.map((r) => r.activity_type));
    const stale = existing.filter(
      (r) => !keep.has(r.activity_type) && !r.deleted_at,
    );
    if (stale.length) await this.rules.softDelete(stale.map((r) => r.id));
  }
}

function toProfile(college: College): CollegeProfile {
  const s = settingsOf(college.settings);
  return {
    id: college.id,
    slug: college.slug,
    name: college.name,
    short_name: college.short_name,
    timezone: college.timezone,
    is_verified: college.is_verified,
    email_domains: (college.domains ?? []).map((d) => d.domain),
    roll_number_pattern: college.roll_number_pattern,
    programmes: s.programmes,
    departments: s.departments,
    paperwork_kits: s.paperwork_kits,
    activity_points: s.activity_points,
  };
}
