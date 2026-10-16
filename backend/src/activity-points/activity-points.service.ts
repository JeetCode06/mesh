import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import {
  ActivityPointRule,
  ActivityCategory,
} from './entities/activity-point-rule.entity';
import { PointDispute, DisputeStatus } from './entities/point-dispute.entity';
import { ClaimPointsDto } from './dto/activity-points.dto';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { CollegeProfile, CollegesService } from '../colleges/colleges.service';
import { buildActivityReport } from './activity-report';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

export interface PointLine {
  source: string;
  category: ActivityCategory;
  points: number;
  detail: string;
  /** Confirmed by a check-in or a club lead; otherwise an estimate. */
  confirmed: boolean;
}

interface Totals {
  total: number;
  institute: number;
  department: number;
  minimums_met: { institute: boolean; department: boolean; total: boolean };
}

export interface PointsSummary {
  confirmed: Totals;
  estimated: Totals;
  institute_minimum: number;
  department_minimum: number;
  total_required: number;
  breakdown: PointLine[];
}

/**
 * Activity points, without faculty accounts:
 *  - checking in at an event credits the college's attendance rule;
 *  - a club lead confirms or rejects claims tied to their club;
 *  - anything else is self-declared and counts as an estimate until the
 *    student's faculty advisor signs the downloadable report.
 */
@Injectable()
export class ActivityPointsService {
  constructor(
    @InjectRepository(ActivityPointRule)
    private readonly ruleRepo: Repository<ActivityPointRule>,
    @InjectRepository(PointDispute)
    private readonly disputeRepo: Repository<PointDispute>,
    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly colleges: CollegesService,
  ) {}

  /** The student's college; points rules and minimums are per college. */
  private collegeOf(userId: string): Promise<CollegeProfile | null> {
    return this.colleges.forUser(userId);
  }

  // ── Rules (read-only; defined in the college config) ─────────────────

  async listRules(
    userId: string,
    page = 1,
    limit = 100,
  ): Promise<PaginatedResult<ActivityPointRule>> {
    const college = await this.collegeOf(userId);
    return paginateRepository(
      this.ruleRepo,
      {
        where: { college_id: college?.id ?? IsNull() },
        order: { category: 'ASC', points: 'DESC' },
      },
      page,
      limit,
    );
  }

  // ── Claims ────────────────────────────────────────────────────────────

  async submitClaim(
    userId: string,
    dto: ClaimPointsDto,
  ): Promise<PointDispute> {
    const college = await this.collegeOf(userId);
    const rule = college
      ? await this.ruleRepo.findOne({
          where: {
            activity_type: dto.claimedActivityType,
            college_id: college.id,
          },
        })
      : null;
    if (!rule) {
      throw new BadRequestException(
        `Unknown activity type '${dto.claimedActivityType}'.`,
      );
    }

    // One open claim per activity type (per semester for recurring ones).
    const existing = await this.disputeRepo.findOne({
      where: {
        user_id: userId,
        claimed_activity_type: dto.claimedActivityType,
        status: DisputeStatus.PENDING,
        ...(dto.semester ? { semester: dto.semester } : {}),
      },
    });
    if (existing) {
      const forSemester = dto.semester ? ` for ${dto.semester}` : '';
      throw new ConflictException(
        `You already have an open claim for '${rule.label}'${forSemester}.`,
      );
    }

    if (dto.activityDetails && dto.activityDetails.length > 1000) {
      throw new BadRequestException(
        'Activity details are too long (max 1000 characters).',
      );
    }
    if (dto.proofUrl && !/^https?:\/\//.test(dto.proofUrl)) {
      throw new BadRequestException('Proof must be an http(s) link.');
    }
    if (dto.proofUrl && dto.proofUrl.length > 2048) {
      throw new BadRequestException('Proof link is too long.');
    }

    return this.disputeRepo.save(
      this.disputeRepo.create({
        user_id: userId,
        activity_details: dto.activityDetails,
        proof_url: dto.proofUrl ?? '',
        claimed_activity_type: dto.claimedActivityType,
        category: rule.category,
        status: DisputeStatus.PENDING,
        semester: dto.semester ?? null,
      }),
    );
  }

  getMyClaims(userId: string): Promise<PointDispute[]> {
    return this.disputeRepo.find({
      where: { user_id: userId },
      relations: ['club'],
      order: { created_at: 'DESC' },
    });
  }

  // ── Totals ────────────────────────────────────────────────────────────

  async getMyPoints(userId: string): Promise<PointsSummary> {
    const college = await this.collegeOf(userId);
    const rules = college
      ? await this.ruleRepo.find({ where: { college_id: college.id } })
      : [];
    const ruleMap = new Map(rules.map((r) => [r.activity_type, r]));
    const breakdown: PointLine[] = [];

    // Attendance: every check-in is confirmed by the scan itself.
    const attendanceType = college?.activity_points?.attendance_rule;
    const attendanceRule = attendanceType && ruleMap.get(attendanceType);
    if (attendanceRule) {
      const attended = await this.registrationRepo.count({
        where: { user_id: userId, status: RegistrationStatus.ATTENDED },
      });
      if (attended > 0) {
        breakdown.push({
          source: attendanceRule.activity_type,
          category: attendanceRule.category,
          points: attended * attendanceRule.points,
          detail: `${attended} event${attended === 1 ? '' : 's'} attended × ${attendanceRule.points}`,
          confirmed: true,
        });
      }
    }

    // Claims: approved ones are confirmed, open ones are estimates. Caps
    // (max_points) apply across both, confirmed first.
    const claims = await this.disputeRepo.find({
      where: [
        { user_id: userId, status: DisputeStatus.APPROVED },
        { user_id: userId, status: DisputeStatus.PENDING },
      ],
      order: { created_at: 'ASC' },
    });
    claims.sort(
      (a, b) =>
        Number(b.status === DisputeStatus.APPROVED) -
        Number(a.status === DisputeStatus.APPROVED),
    );

    const used = new Map<string, number>();
    for (const claim of claims) {
      const rule = ruleMap.get(claim.claimed_activity_type);
      if (!rule || rule.points <= 0) continue;

      const soFar = used.get(rule.activity_type) ?? 0;
      const cap = rule.max_points ?? Infinity;
      const points = Math.min(rule.points, Math.max(0, cap - soFar));
      if (points <= 0) continue;
      used.set(rule.activity_type, soFar + points);

      const confirmed = claim.status === DisputeStatus.APPROVED;
      const capped = points < rule.points ? ` (capped at ${cap})` : '';
      breakdown.push({
        source: rule.activity_type,
        category: claim.category,
        points,
        detail: `${claim.activity_details.substring(0, 80)}${capped}`,
        confirmed,
      });
    }

    const min = college?.activity_points?.minimums ?? {
      institute: 0,
      department: 0,
      total: 0,
    };
    const totals = (lines: PointLine[]): Totals => {
      const sum = (c: ActivityCategory) =>
        lines.filter((l) => l.category === c).reduce((s, l) => s + l.points, 0);
      const institute = sum(ActivityCategory.INSTITUTE);
      const department = sum(ActivityCategory.DEPARTMENT);
      const total = institute + department;
      return {
        total,
        institute,
        department,
        minimums_met: {
          institute: institute >= min.institute,
          department: department >= min.department,
          total:
            total >= min.total &&
            institute >= min.institute &&
            department >= min.department,
        },
      };
    };

    return {
      confirmed: totals(breakdown.filter((l) => l.confirmed)),
      estimated: totals(breakdown),
      institute_minimum: min.institute,
      department_minimum: min.department,
      total_required: min.total,
      breakdown,
    };
  }

  // ── Report for the faculty advisor ────────────────────────────────────

  /** A Word document the student prints and takes to their advisor. */
  async generateReport(
    userId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const student = await this.userRepo.findOne({ where: { id: userId } });
    if (!student) throw new NotFoundException('User not found');
    const college = await this.collegeOf(userId);
    if (!college) {
      throw new BadRequestException('Activity points belong to a college.');
    }

    const [summary, claims, rules] = await Promise.all([
      this.getMyPoints(userId),
      this.getMyClaims(userId),
      this.ruleRepo.find({
        where: { college_id: college.id },
        withDeleted: true,
      }),
    ]);

    const buffer = await buildActivityReport({
      config: college,
      student,
      summary,
      claims,
      rules: new Map(rules.map((r) => [r.activity_type, r])),
    });

    const safeName = student.name.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `Activity_Points_${safeName}_${student.roll_number ?? 'report'}.docx`;
    return { buffer, filename };
  }
}
