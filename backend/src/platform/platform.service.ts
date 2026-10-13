import {
  BadRequestException,
  Injectable,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { CollegesService } from '../colleges/colleges.service';
import { UsersService } from '../users/users.service';
import { BillingService } from '../billing/billing.service';
import { AuthService } from '../auth/auth.service';
import { SystemConfigService } from '../system-config/system-config.service';
import { UserRole } from '../users/entities/user.entity';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class OnboardCollegeDto {
  @IsString()
  @MaxLength(200)
  collegeName!: string;

  @IsString()
  @MaxLength(100)
  domainSuffix!: string;

  @IsString()
  @MaxLength(200)
  adminName!: string;

  @IsEmail()
  adminEmail!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  adminPassword!: string;
}

@Injectable()
export class PlatformService {
  constructor(
    private readonly collegesService: CollegesService,
    private readonly usersService: UsersService,
    private readonly billingService: BillingService,
    private readonly systemConfigService: SystemConfigService,
    // inject AuthService to record password history
    @Inject(forwardRef(() => AuthService))
    private readonly authService: AuthService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async getAllColleges() {
    return this.collegesService.findAll();
  }

  /**
   * Cross-college platform analytics: totals, revenue, and subscription
   * breakdown by plan/status. Read-only aggregate queries, run in parallel.
   */
  async getAnalytics(): Promise<Record<string, unknown>> {
    const [colleges, users, events, registrations, revenue, byStatus, byPlan] =
      await Promise.all([
        this.dataSource.query(`SELECT COUNT(*) FROM colleges`),
        this.dataSource.query(`SELECT COUNT(*) FROM users`),
        this.dataSource.query(
          `SELECT COUNT(*) FROM events WHERE deleted_at IS NULL`,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) FROM registrations WHERE status = 'CONFIRMED'`,
        ),
        this.dataSource.query(
          `SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE status = 'success'`,
        ),
        this.dataSource.query(
          `SELECT status, COUNT(*) FROM college_subscriptions GROUP BY status`,
        ),
        this.dataSource.query(
          `SELECT sp.name, COUNT(*) FROM college_subscriptions cs
         JOIN subscription_plans sp ON sp.id = cs.plan_id
         GROUP BY sp.name`,
        ),
      ]);

    return {
      total_colleges: parseInt(colleges[0]?.count ?? '0', 10),
      total_users: parseInt(users[0]?.count ?? '0', 10),
      total_events: parseInt(events[0]?.count ?? '0', 10),
      total_confirmed_registrations: parseInt(
        registrations[0]?.count ?? '0',
        10,
      ),
      total_revenue_inr: parseFloat(revenue[0]?.total ?? '0'),
      subscriptions_by_status: Object.fromEntries(
        byStatus.map((r: { status: string; count: string }) => [
          r.status,
          parseInt(r.count, 10),
        ]),
      ),
      subscriptions_by_plan: Object.fromEntries(
        byPlan.map((r: { name: string; count: string }) => [
          r.name,
          parseInt(r.count, 10),
        ]),
      ),
    };
  }

  /** SUPERADMIN view of runtime config (maintenance mode, min app version, etc). */
  async getPlatformConfig(): Promise<Record<string, string>> {
    return this.systemConfigService.getAllConfigs();
  }

  /** Upserts one or more runtime config key/value pairs. */
  async updatePlatformConfig(
    config: Record<string, unknown>,
  ): Promise<Record<string, string>> {
    for (const [key, value] of Object.entries(config)) {
      await this.systemConfigService.set(key, String(value));
    }
    return this.systemConfigService.getAllConfigs();
  }

  /** Lightweight platform-wide counters (cheaper than getAnalytics, no revenue/subscription breakdown). */
  async getMetrics(): Promise<Record<string, number>> {
    const [colleges, users, events] = await Promise.all([
      this.dataSource.query(`SELECT COUNT(*) FROM colleges`),
      this.dataSource.query(`SELECT COUNT(*) FROM users`),
      this.dataSource.query(
        `SELECT COUNT(*) FROM events WHERE deleted_at IS NULL`,
      ),
    ]);

    return {
      total_colleges: parseInt(colleges[0]?.count ?? '0', 10),
      total_users: parseInt(users[0]?.count ?? '0', 10),
      total_events: parseInt(events[0]?.count ?? '0', 10),
    };
  }

  async onboard(dto: OnboardCollegeDto): Promise<Record<string, unknown>> {
    if (dto.domainSuffix.startsWith('@')) {
      throw new BadRequestException(
        'domain_suffix must not include the @ symbol.',
      );
    }

    const existing = await this.collegesService.findByDomain(dto.domainSuffix);
    if (existing) {
      throw new BadRequestException(
        `Domain ${dto.domainSuffix} is already registered.`,
      );
    }

    const college = await this.collegesService.create({
      name: dto.collegeName,
      domain_suffix: dto.domainSuffix,
    });

    const hashedPassword = await bcrypt.hash(dto.adminPassword, 12);
    const admin = await this.usersService.create({
      name: dto.adminName,
      email: dto.adminEmail,
      password: hashedPassword,
      role: UserRole.ADMIN,
      college_id: college.id,
      is_verified: true,
    });

    // record password in history so admin can't "reset" to same password
    await this.authService.recordPasswordHistory(admin.id, hashedPassword);

    const subscription = await this.billingService.startTrial(
      college.id,
      dto.adminEmail,
      dto.collegeName,
    );

    return {
      message: `${dto.collegeName} onboarded successfully. 30-day trial started.`,
      college: {
        id: college.id,
        name: college.name,
        domain: college.domain_suffix,
      },
      admin: { id: admin.id, email: admin.email },
      trial: {
        status: subscription.status,
        endsAt: subscription.trialEndsAt,
      },
    };
  }
}
