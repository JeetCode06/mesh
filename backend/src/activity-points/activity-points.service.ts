import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import {
  ActivityPointRule,
  ActivityCategory,
} from './entities/activity-point-rule.entity';
import { PointDispute, DisputeStatus } from './entities/point-dispute.entity';
import { CreatePointRuleDto, ClaimPointsDto } from './dto/activity-points.dto';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { CollegeConfigService } from '../college-config/college-config.service';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

@Injectable()
export class ActivityPointsService {
  constructor(
    @InjectRepository(ActivityPointRule)
    private readonly ruleRepo: Repository<ActivityPointRule>,
    @InjectRepository(PointDispute)
    private readonly disputeRepo: Repository<PointDispute>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly collegeConfig: CollegeConfigService,
  ) {}

  /** Points needed per category to meet the requirement (college config). */
  private get minimums() {
    return (
      this.collegeConfig.config.activity_points?.minimums ?? {
        institute: 0,
        department: 0,
        total: 0,
      }
    );
  }

  // ── Rules (admin) ──────────────────────────────────────────────────────

  async createRule(dto: CreatePointRuleDto): Promise<ActivityPointRule> {
    const existing = await this.ruleRepo.findOne({
      where: { activity_type: dto.activityType },
    });
    if (existing)
      throw new ConflictException(
        `Rule for '${dto.activityType}' already exists`,
      );
    const rule = this.ruleRepo.create({
      activity_type: dto.activityType,
      label: dto.label,
      category: dto.category,
      points: dto.points,
      max_points: dto.maxPoints,
      description: dto.description,
    });
    return this.ruleRepo.save(rule);
  }

  // paginated (default limit 100 — rules are a small config set)
  async listRules(
    page = 1,
    limit = 100,
  ): Promise<PaginatedResult<ActivityPointRule>> {
    return paginateRepository(
      this.ruleRepo,
      {
        order: { category: 'ASC', points: 'DESC' },
      },
      page,
      limit,
    );
  }

  async updateRule(
    id: string,
    dto: Partial<CreatePointRuleDto>,
  ): Promise<ActivityPointRule> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new NotFoundException('Rule not found');
    if (dto.activityType !== undefined) rule.activity_type = dto.activityType;
    if (dto.label !== undefined) rule.label = dto.label;
    if (dto.category !== undefined) rule.category = dto.category;
    if (dto.points !== undefined) rule.points = dto.points;
    if (dto.maxPoints !== undefined) rule.max_points = dto.maxPoints;
    if (dto.description !== undefined) rule.description = dto.description;
    return this.ruleRepo.save(rule);
  }

  // soft delete instead of hard delete — preserves rule data for
  // approved disputes that reference it. Requires @DeleteDateColumn on entity.
  async deleteRule(id: string): Promise<void> {
    const rule = await this.ruleRepo.findOne({ where: { id } });
    if (!rule) throw new NotFoundException('Rule not found');
    await this.ruleRepo.softDelete(id);
  }

  // ── Seed default rules from NITC Activity Credit guidelines ───────────

  async seedDefaultRules(): Promise<{ created: number; skipped: number }> {
    const defaults = this.getDefaultRules();
    let created = 0;
    let skipped = 0;

    for (const rule of defaults) {
      const existing = await this.ruleRepo.findOne({
        where: { activity_type: rule.activity_type },
      });
      if (existing) {
        skipped++;
        continue;
      }
      await this.ruleRepo.save(this.ruleRepo.create(rule));
      created++;
    }

    return { created, skipped };
  }

  private getDefaultRules(): Partial<ActivityPointRule>[] {
    const I = ActivityCategory.INSTITUTE;
    const D = ActivityCategory.DEPARTMENT;

    return [
      // ── Institute: Paper / Talk Presentations ──────────────────────────
      {
        activity_type: 'paper_presentation_external',
        label: 'Paper/Talk at external conference or workshop',
        category: I,
        points: 10,
        description:
          'Presenting at a reputed conference/workshop/symposium outside the institute',
      },
      {
        activity_type: 'paper_presentation_internal',
        label: 'Paper/Talk at internal conference or workshop',
        category: I,
        points: 5,
        description:
          'Presenting at a conference/workshop/symposium within the institute',
      },
      {
        activity_type: 'conference_participation',
        label: 'Attending conference, workshop, or invited lecture',
        category: I,
        points: 3,
        description:
          'Participating (not presenting) in a reputed conference/workshop/symposium/invited lecture',
      },
      {
        activity_type: 'presentation_prize',
        label: 'Prize for paper/talk presentation',
        category: I,
        points: 5,
        description: 'Prize winner at any presentation event',
      },

      // ── Institute: Organising / Coordinating Events ────────────────────
      {
        activity_type: 'event_coordinator',
        label: 'Event coordinator',
        category: I,
        points: 5,
        description: 'Coordinator of a club/section/centre event',
      },
      {
        activity_type: 'event_team_lead',
        label: 'Event team lead',
        category: I,
        points: 3,
        description: 'Team lead for a club/section/centre event',
      },
      {
        activity_type: 'event_volunteer',
        label: 'Student volunteer at event',
        category: I,
        points: 2,
        description: 'Student volunteer for a club/section/centre/other event',
      },

      // ── Institute: Club / Chapter Membership ───────────────────────────
      {
        activity_type: 'club_office_bearer',
        label: 'Club/chapter office bearer (per semester)',
        category: I,
        points: 3,
        description: 'Office bearer of a club or student chapter',
      },
      {
        activity_type: 'club_member',
        label: 'Club/chapter member (per semester)',
        category: I,
        points: 2,
        description: 'Member of a club or student chapter',
      },
      {
        activity_type: 'sac_executive',
        label: 'SAC Executive Member (per semester)',
        category: I,
        points: 10,
        description: 'Student Activity Council executive member',
      },

      // ── Institute: Competitions ────────────────────────────────────────
      {
        activity_type: 'competition_institute_participation',
        label: 'Institute-level competition participation',
        category: I,
        points: 5,
      },
      {
        activity_type: 'competition_institute_prize',
        label: 'Institute-level competition prize',
        category: I,
        points: 10,
      },
      {
        activity_type: 'competition_district_participation',
        label: 'District-level competition participation',
        category: I,
        points: 10,
      },
      {
        activity_type: 'competition_district_prize',
        label: 'District-level competition prize',
        category: I,
        points: 15,
      },
      {
        activity_type: 'competition_state_participation',
        label: 'State-level competition participation',
        category: I,
        points: 15,
      },
      {
        activity_type: 'competition_state_prize',
        label: 'State-level competition prize',
        category: I,
        points: 20,
      },
      {
        activity_type: 'competition_national_participation',
        label: 'National-level competition participation',
        category: I,
        points: 20,
      },
      {
        activity_type: 'competition_national_prize',
        label: 'National-level competition prize',
        category: I,
        points: 25,
      },

      // ── Institute: NSS ─────────────────────────────────────────────────
      {
        activity_type: 'nss_basic_activity',
        label: 'NSS basic activity (cleaning drive, blood donation, etc)',
        category: I,
        points: 5,
      },
      {
        activity_type: 'nss_advanced_activity',
        label: 'NSS advanced activity (workshop, sports day, etc)',
        category: I,
        points: 10,
      },
      {
        activity_type: 'nss_annual_camp',
        label: 'NSS Annual Camp',
        category: I,
        points: 20,
      },

      // ── Institute: NCC ─────────────────────────────────────────────────
      {
        activity_type: 'ncc_institutional_training',
        label: 'NCC institutional training (per semester, 50 hrs)',
        category: I,
        points: 5,
      },
      {
        activity_type: 'ncc_camp',
        label: 'NCC camp training (per camp, 10 days)',
        category: I,
        points: 8,
      },
      {
        activity_type: 'ncc_special_camp',
        label: 'NCC special camp (group/directorate/national/YIP)',
        category: I,
        points: 10,
      },
      {
        activity_type: 'ncc_b_certificate',
        label: 'NCC B Certificate (2nd year, group level)',
        category: I,
        points: 15,
      },
      {
        activity_type: 'ncc_c_certificate',
        label: 'NCC C Certificate (3rd year, directorate level)',
        category: I,
        points: 30,
      },

      // ── Department: Mandatory Basket ───────────────────────────────────
      {
        activity_type: 'mandatory_env_studies',
        label: 'Environmental Studies activity',
        category: D,
        points: 5,
        description: 'Mandatory — complete within first two years',
      },
      {
        activity_type: 'mandatory_value_education',
        label: 'Value Education activity',
        category: D,
        points: 5,
        description: 'Mandatory — complete within first two years',
      },
      {
        activity_type: 'mandatory_indian_constitution',
        label: 'Indian Constitution activity',
        category: D,
        points: 5,
        description: 'Mandatory — complete within first two years',
      },
      {
        activity_type: 'mandatory_sustainable_tech',
        label: 'Sustainable Technologies activity',
        category: D,
        points: 5,
        description: 'Mandatory — complete within first two years',
      },

      // ── Department: Student Association ────────────────────────────────
      {
        activity_type: 'dept_assoc_office_bearer',
        label: 'Department association office bearer (per semester)',
        category: D,
        points: 5,
      },
      {
        activity_type: 'dept_assoc_coordinator',
        label: 'Student coordinator for department event',
        category: D,
        points: 5,
      },
      {
        activity_type: 'dept_assoc_participation',
        label: 'Participation in department association event',
        category: D,
        points: 2,
      },
      {
        activity_type: 'dept_assoc_prize',
        label: 'Prize in department association event',
        category: D,
        points: 5,
      },

      // ── Department: Other Department Activities ────────────────────────
      {
        activity_type: 'dept_volunteering',
        label: 'Volunteering for department event',
        category: D,
        points: 3,
      },
      {
        activity_type: 'dept_event_participation',
        label: 'Participation in department event/talk/workshop',
        category: D,
        points: 2,
      },
      {
        activity_type: 'dept_event_prize',
        label: 'Prize in department event',
        category: D,
        points: 5,
      },

      // ── Department: FA-Assigned Activities ────────────────────────────
      {
        activity_type: 'fa_class_rep',
        label: 'Class representative (per semester)',
        category: D,
        points: 5,
      },
      {
        activity_type: 'fa_assigned_activity',
        label: 'FA-assigned activity',
        category: D,
        points: 2,
      },

      // ── Department: Online Courses ─────────────────────────────────────
      {
        activity_type: 'mooc_course',
        label: 'MOOC/online course completion',
        category: D,
        points: 5,
        max_points: 20,
        description:
          'NPTEL, Coursera, etc. — capped at 20 pts total. Must not overlap with credited courses.',
      },

      // ── Department: Internship / Industrial Visit ──────────────────────
      {
        activity_type: 'internship',
        label: 'Internship / industrial visit / project',
        category: D,
        points: 5,
        description:
          'FA decides exact points (2–10) based on department policy. Override in review.',
      },
    ];
  }

  // ── Student claim flow ────────────────────────────────────────────────

  async submitClaim(
    userId: string,
    dto: ClaimPointsDto,
  ): Promise<PointDispute> {
    const rule = await this.ruleRepo.findOne({
      where: { activity_type: dto.claimedActivityType },
    });
    if (!rule) {
      throw new BadRequestException(
        `Unknown activity_type '${dto.claimedActivityType}'. Call GET /activity-points/rules to see valid types.`,
      );
    }

    // prevent duplicate claims: for semester-tagged claims, check same type + same semester;
    // for one-off claims, check same type while any PENDING exists
    const dupWhere: Record<string, unknown> = {
      user_id: userId,
      claimed_activity_type: dto.claimedActivityType,
      status: DisputeStatus.PENDING,
    };
    if (dto.semester) dupWhere['semester'] = dto.semester;

    const existingPending = await this.disputeRepo.findOne({ where: dupWhere });
    if (existingPending) {
      const semesterMsg = dto.semester ? ` for semester '${dto.semester}'` : '';
      throw new ConflictException(
        `You already have a pending claim for '${dto.claimedActivityType}'${semesterMsg}. Wait for it to be reviewed before submitting another.`,
      );
    }

    // validate activity_details and proof_url to prevent abuse
    if (dto.activityDetails && dto.activityDetails.length > 1000) {
      throw new BadRequestException(
        'activity_details is too long (max 1000 characters)',
      );
    }
    if (dto.proofUrl && !/^https?:\/\//.test(dto.proofUrl)) {
      throw new BadRequestException(
        'proof_url must be a valid HTTP or HTTPS URL',
      );
    }
    if (dto.proofUrl && dto.proofUrl.length > 2048) {
      throw new BadRequestException(
        'proof_url is too long (max 2048 characters)',
      );
    }

    const dispute = this.disputeRepo.create({
      user_id: userId,
      activity_details: dto.activityDetails,
      proof_url: dto.proofUrl ?? '',
      claimed_activity_type: dto.claimedActivityType,
      category: rule.category,
      status: DisputeStatus.PENDING,
      semester: dto.semester ?? null,
    });
    return this.disputeRepo.save(dispute);
  }

  async getMyClaims(userId: string): Promise<PointDispute[]> {
    return this.disputeRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
  }

  // ── Point totals with confirmed vs estimated split ────────────────────
  // confirmed = auto (membership duration + attended events) + APPROVED disputes
  // estimated = confirmed + PENDING disputes (FA verifies at year end)

  async getMyPoints(userId: string): Promise<{
    confirmed: {
      total: number;
      institute: number;
      department: number;
      minimums_met: { institute: boolean; department: boolean; total: boolean };
    };
    estimated: {
      total: number;
      institute: number;
      department: number;
      minimums_met: { institute: boolean; department: boolean; total: boolean };
    };
    institute_minimum: number;
    department_minimum: number;
    total_required: number;
    breakdown: {
      source: string;
      category: ActivityCategory;
      points: number;
      detail: string;
      confirmed: boolean;
    }[];
  }> {
    const rules = await this.ruleRepo.find();
    const ruleMap = new Map(rules.map((r) => [r.activity_type, r]));

    const breakdown: {
      source: string;
      category: ActivityCategory;
      points: number;
      detail: string;
      confirmed: boolean;
    }[] = [];

    // ── Auto: club membership from club_memberships table ─────────────
    const memberships: { role: string; days: string }[] =
      await this.dataSource.query(
        `SELECT cm.role,
              EXTRACT(EPOCH FROM (COALESCE(cm.deleted_at, NOW()) - cm.joined_at)) / 86400 AS days
       FROM club_memberships cm
       WHERE cm.user_id = $1`,
        [userId],
      );

    const membershipAccumulator = new Map<
      string,
      { totalDays: number; role: string }
    >();
    for (const m of memberships) {
      let activityType: string | null = null;
      if (m.role === 'lead' || m.role === 'admin')
        activityType = 'club_office_bearer';
      else if (m.role === 'member' || m.role === 'volunteer')
        activityType = 'club_member';
      if (!activityType) continue;
      const prev = membershipAccumulator.get(activityType) ?? {
        totalDays: 0,
        role: m.role,
      };
      membershipAccumulator.set(activityType, {
        totalDays: prev.totalDays + parseFloat(m.days),
        role: m.role,
      });
    }

    for (const [activityType, { totalDays, role }] of membershipAccumulator) {
      const rule = ruleMap.get(activityType);
      if (rule) {
        const annualPoints = rule.points * 2;
        const pts = Math.round((totalDays / 365) * annualPoints);
        if (pts <= 0) continue;
        breakdown.push({
          source: activityType,
          category: rule.category,
          points: pts,
          detail: `${Math.round(totalDays)} days as ${role} x ${annualPoints} annual pts / 365`,
          confirmed: true,
        });
      }
    }

    // ── Auto: events attended → conference_participation (3 pts) ────────
    const attendedRule = ruleMap.get('conference_participation');
    if (attendedRule) {
      const rows: { count: string }[] = await this.dataSource.query(
        `SELECT COUNT(*) as count FROM registrations WHERE user_id = $1 AND status = $2`,
        [userId, RegistrationStatus.ATTENDED],
      );
      const count = parseInt(rows[0]?.count ?? '0', 10);
      if (count > 0) {
        breakdown.push({
          source: 'conference_participation',
          category: attendedRule.category,
          points: count * attendedRule.points,
          detail: `${count} events attended via Mesh x ${attendedRule.points} pts`,
          confirmed: true,
        });
      }
    }

    // ── Manual: approved point_disputes ──────────────────────────────────
    const approved = await this.disputeRepo.find({
      where: { user_id: userId, status: DisputeStatus.APPROVED },
    });

    const typeAccumulator = new Map<string, number>();
    for (const claim of approved) {
      const rule = ruleMap.get(claim.claimed_activity_type);
      const pts = claim.override_points ?? rule?.points ?? 0;
      if (pts <= 0) continue;

      if (rule?.max_points != null) {
        const soFar = typeAccumulator.get(claim.claimed_activity_type) ?? 0;
        const allowed = Math.max(0, rule.max_points - soFar);
        const actual = Math.min(pts, allowed);
        typeAccumulator.set(claim.claimed_activity_type, soFar + actual);
        if (actual <= 0) continue;
        breakdown.push({
          source: `manual:${claim.claimed_activity_type}`,
          category: claim.category,
          points: actual,
          detail: `${claim.activity_details.substring(0, 80)}${pts !== actual ? ` (capped at ${rule.max_points} total)` : ''}`,
          confirmed: true,
        });
      } else {
        breakdown.push({
          source: `manual:${claim.claimed_activity_type}`,
          category: claim.category,
          points: pts,
          detail: claim.activity_details.substring(0, 80),
          confirmed: true,
        });
      }
    }

    // ── PENDING disputes: counted as estimated only ───────────────────────
    const pending = await this.disputeRepo.find({
      where: { user_id: userId, status: DisputeStatus.PENDING },
    });
    const pendingAccumulator = new Map<string, number>();
    for (const claim of pending) {
      const rule = ruleMap.get(claim.claimed_activity_type);
      const pts = claim.override_points ?? rule?.points ?? 0;
      if (pts <= 0) continue;

      if (rule?.max_points != null) {
        const confirmedSoFar =
          typeAccumulator.get(claim.claimed_activity_type) ?? 0;
        const pendingSoFar =
          pendingAccumulator.get(claim.claimed_activity_type) ?? 0;
        const allowed = Math.max(
          0,
          rule.max_points - confirmedSoFar - pendingSoFar,
        );
        const actual = Math.min(pts, allowed);
        pendingAccumulator.set(
          claim.claimed_activity_type,
          pendingSoFar + actual,
        );
        if (actual <= 0) continue;
        breakdown.push({
          source: `pending:${claim.claimed_activity_type}`,
          category: claim.category,
          points: actual,
          detail: `[Pending] ${claim.activity_details.substring(0, 80)}`,
          confirmed: false,
        });
      } else {
        breakdown.push({
          source: `pending:${claim.claimed_activity_type}`,
          category: claim.category,
          points: pts,
          detail: `[Pending] ${claim.activity_details.substring(0, 80)}`,
          confirmed: false,
        });
      }
    }

    // ── Totals ────────────────────────────────────────────────────────────
    const confirmedBreakdown = breakdown.filter((b) => b.confirmed);
    const confirmedInstitute = confirmedBreakdown
      .filter((b) => b.category === ActivityCategory.INSTITUTE)
      .reduce((s, b) => s + b.points, 0);
    const confirmedDepartment = confirmedBreakdown
      .filter((b) => b.category === ActivityCategory.DEPARTMENT)
      .reduce((s, b) => s + b.points, 0);
    const confirmedTotal = confirmedInstitute + confirmedDepartment;

    const estimatedInstitute = breakdown
      .filter((b) => b.category === ActivityCategory.INSTITUTE)
      .reduce((s, b) => s + b.points, 0);
    const estimatedDepartment = breakdown
      .filter((b) => b.category === ActivityCategory.DEPARTMENT)
      .reduce((s, b) => s + b.points, 0);
    const estimatedTotal = estimatedInstitute + estimatedDepartment;

    const min = this.minimums;
    const toMinimumsMet = (i: number, d: number, t: number) => ({
      institute: i >= min.institute,
      department: d >= min.department,
      total: t >= min.total && i >= min.institute && d >= min.department,
    });

    return {
      confirmed: {
        total: confirmedTotal,
        institute: confirmedInstitute,
        department: confirmedDepartment,
        minimums_met: toMinimumsMet(
          confirmedInstitute,
          confirmedDepartment,
          confirmedTotal,
        ),
      },
      estimated: {
        total: estimatedTotal,
        institute: estimatedInstitute,
        department: estimatedDepartment,
        minimums_met: toMinimumsMet(
          estimatedInstitute,
          estimatedDepartment,
          estimatedTotal,
        ),
      },
      institute_minimum: this.minimums.institute,
      department_minimum: this.minimums.department,
      total_required: this.minimums.total,
      breakdown,
    };
  }

  // ── Leaderboard ───────────────────────────────────────────────────────
  // club_pts subquery now matches membership role to the correct
  // activity_point_rule instead of cross-joining both rules with every row.

  // accept optional collegeId to scope leaderboard by college
  // parameterized LIMIT to prevent SQL injection
  async getLeaderboard(
    department?: string,
    batchYear?: number,
    limit = 20,
    collegeId?: string,
  ) {
    const params: (string | number)[] = [];
    const conditions: string[] = ["u.role = 'student'"];

    if (collegeId) {
      params.push(collegeId);
      conditions.push(`u.college_id = $${params.length}`);
    }

    if (department) {
      params.push(department);
      conditions.push(`u.department = $${params.length}`);
    }

    if (batchYear) {
      params.push(batchYear);
      conditions.push(`u.batch_year = $${params.length}`);
    }

    // clamp limit to 1-100 to prevent SQL injection
    const limitValue = Math.max(
      1,
      Math.min(100, Math.floor(Number(limit) || 20)),
    );
    params.push(limitValue);
    const limitParamIndex = params.length;

    const userFilter = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // Align leaderboard calculation with getMyPoints()
    // Include attended events points, fix club membership point calculation to account for days
    const query =
      `SELECT
         u.id, u.name, u.department, u.batch_year,
         COALESCE(dispute_pts.total, 0) +
         COALESCE(club_pts.total, 0) +
         COALESCE(attended_pts.total, 0) AS total_points
       FROM users u
       LEFT JOIN (
         SELECT pd.user_id, SUM(COALESCE(pd.override_points, r.points)) AS total
         FROM point_disputes pd
         JOIN activity_point_rules r ON r.activity_type = pd.claimed_activity_type
         WHERE pd.status = 'APPROVED'
         GROUP BY pd.user_id
       ) dispute_pts ON dispute_pts.user_id = u.id
       LEFT JOIN (
         SELECT cm.user_id,
           SUM(
             CASE
               WHEN cm.role IN ('lead', 'admin') THEN
                 ROUND((EXTRACT(EPOCH FROM (COALESCE(cm.deleted_at, NOW()) - cm.joined_at)) / 86400 / 365.0) * (r.points * 2))
               WHEN cm.role IN ('member', 'volunteer') THEN
                 ROUND((EXTRACT(EPOCH FROM (COALESCE(cm.deleted_at, NOW()) - cm.joined_at)) / 86400 / 365.0) * (r.points * 2))
             END
           ) AS total
         FROM club_memberships cm
         JOIN activity_point_rules r
           ON (cm.role IN ('lead', 'admin') AND r.activity_type = 'club_office_bearer')
           OR (cm.role IN ('member', 'volunteer') AND r.activity_type = 'club_member')
         WHERE EXTRACT(EPOCH FROM (COALESCE(cm.deleted_at, NOW()) - cm.joined_at)) / 86400 > 0
         GROUP BY cm.user_id
       ) club_pts ON club_pts.user_id = u.id
       LEFT JOIN (
         SELECT reg.user_id, COUNT(*) * r.points AS total
         FROM registrations reg
         JOIN activity_point_rules r ON r.activity_type = 'conference_participation'
         WHERE reg.status = 'attended'
         GROUP BY reg.user_id
       ) attended_pts ON attended_pts.user_id = u.id
       ${userFilter}
       ORDER BY total_points DESC
       LIMIT $` + limitParamIndex;

    return this.dataSource.query(query, params);
  }
}
