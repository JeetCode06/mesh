import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { Repository } from 'typeorm';
import { parse } from 'yaml';
import { College } from '../colleges/entities/college.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { Category } from '../categories/entities/category.entity';
import { CollegeConfig, collegeConfigSchema } from './college-config.schema';

/** Thrown at boot when the college config file is missing or invalid. */
export class CollegeConfigError extends Error {}

/**
 * Parses and validates a college config document. Exported separately so it
 * can be tested without a file system or a database.
 */
export function parseCollegeConfig(source: string): CollegeConfig {
  let raw: unknown;
  try {
    raw = parse(source);
  } catch (err) {
    throw new CollegeConfigError(
      `College config is not valid YAML: ${(err as Error).message}`,
    );
  }
  const { value, error } = collegeConfigSchema.validate(raw, {
    abortEarly: false,
    convert: true,
  });
  if (error) {
    const problems = error.details.map((d) => `  - ${d.message}`).join('\n');
    throw new CollegeConfigError(`College config is invalid:\n${problems}`);
  }
  return value;
}

/**
 * The deployment's college configuration (COLLEGE_CONFIG).
 *
 * The file is the source of truth for everything that differs between
 * colleges. On boot it is mirrored into the database: the single `colleges`
 * row and the activity-point rules.
 */
@Injectable()
export class CollegeConfigService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CollegeConfigService.name);
  readonly config: CollegeConfig;
  private _collegeId: string | null = null;

  constructor(
    configService: ConfigService,
    @InjectRepository(College)
    private readonly collegeRepo: Repository<College>,
    @InjectRepository(ActivityPointRule)
    private readonly ruleRepo: Repository<ActivityPointRule>,
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
  ) {
    const path = configService.get<string>('COLLEGE_CONFIG');
    if (!path) {
      throw new CollegeConfigError(
        'COLLEGE_CONFIG is not set. Point it at a college config file, ' +
          'e.g. ../config/college.example.yaml.',
      );
    }
    let source: string;
    try {
      source = readFileSync(resolve(path), 'utf8');
    } catch {
      throw new CollegeConfigError(
        `Cannot read college config at ${resolve(path)}`,
      );
    }
    this.config = parseCollegeConfig(source);
  }

  /** The id of this deployment's college row. Available after boot. */
  get collegeId(): string {
    if (!this._collegeId) {
      throw new Error('College has not been synced yet');
    }
    return this._collegeId;
  }

  /** Whether an email address belongs to one of the college's domains. */
  isCollegeEmail(email: string): boolean {
    const domain = email.split('@').pop()?.toLowerCase();
    return !!domain && this.config.email_domains.includes(domain);
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.syncCollege();
    await this.syncActivityPointRules();
    await this.syncEventCategories();
  }

  private async syncCollege(): Promise<void> {
    const c = this.config;
    const fields: Partial<College> = {
      name: c.name,
      domain_suffix: c.email_domains[0],
      location: c.location ?? null,
      logo_url: c.branding.logo_url ?? null,
      primary_color: c.branding.primary_color ?? null,
      email_from_name: c.branding.email_from_name ?? null,
      roll_number_pattern: c.roll_number_pattern ?? null,
    };
    const existing =
      (await this.collegeRepo.findOne({
        where: { domain_suffix: c.email_domains[0] },
      })) ?? (await this.collegeRepo.findOne({ where: { name: c.name } }));

    if (existing) {
      await this.collegeRepo.update(existing.id, fields);
      this._collegeId = existing.id;
    } else {
      const created = await this.collegeRepo.save(
        this.collegeRepo.create(fields),
      );
      this._collegeId = created.id;
      this.logger.log(`Created college "${c.name}"`);
    }
  }

  /**
   * Adds categories that are new and restores ones that were removed and
   * listed again. Categories dropped from the file are soft-deleted; events
   * that use them keep the reference.
   */
  private async syncEventCategories(): Promise<void> {
    const wanted = this.config.event_categories;
    const existing = await this.categoryRepo.find({ withDeleted: true });
    const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));

    for (const name of wanted) {
      const row = byName.get(name.toLowerCase());
      if (!row) {
        await this.categoryRepo.save(
          this.categoryRepo.create({ name, college_id: this.collegeId }),
        );
      } else if (row.deleted_at || row.name !== name) {
        await this.categoryRepo.update(row.id, { name, deleted_at: null });
      }
    }

    const keep = new Set(wanted.map((n) => n.toLowerCase()));
    const stale = existing.filter(
      (c) => !keep.has(c.name.toLowerCase()) && !c.deleted_at,
    );
    if (stale.length) {
      await this.categoryRepo.softDelete(stale.map((c) => c.id));
    }
  }

  /**
   * Inserts rules that are new and updates changed ones. Rules removed from
   * the file are soft-deleted, so claims that already reference them keep
   * their history.
   */
  private async syncActivityPointRules(): Promise<void> {
    const wanted = this.config.activity_points?.rules ?? [];
    const existing = await this.ruleRepo.find({ withDeleted: true });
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
      if (!row) {
        await this.ruleRepo.save(
          this.ruleRepo.create({
            activity_type: rule.activity_type,
            ...fields,
          }),
        );
      } else {
        await this.ruleRepo.update(row.id, { ...fields, deleted_at: null });
      }
    }

    const keep = new Set(wanted.map((r) => r.activity_type));
    const stale = existing.filter(
      (r) => !keep.has(r.activity_type) && !r.deleted_at,
    );
    if (stale.length) {
      await this.ruleRepo.softDelete(stale.map((r) => r.id));
    }
  }
}
