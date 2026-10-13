import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

import {
  ApplicationPeriod,
  ApplicationPeriodStatus,
} from './entities/application-period.entity';
import { Application, ApplicationStatus } from './entities/application.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { UserRole } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

import { CreateApplicationPeriodDto } from './dto/create-application-period.dto';
import { SubmitApplicationDto } from './dto/submit-application.dto';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto';
import { UpdatePeriodStatusDto } from './dto/update-period-status.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';

/** Human-readable FCM push copy for each application status transition. */
const STATUS_NOTIFICATION: Record<
  ApplicationStatus,
  { title: string; body: string }
> = {
  [ApplicationStatus.PENDING]: {
    title: 'Application Received',
    body: 'Your application has been received and is under review.',
  },
  [ApplicationStatus.SHORTLISTED]: {
    title: "You've Been Shortlisted! 🎉",
    body: 'Congratulations! Your application has been shortlisted. Stay tuned for next steps.',
  },
  [ApplicationStatus.ACCEPTED]: {
    title: 'Application Accepted! 🎊',
    body: 'Congratulations! Your application has been accepted. Welcome aboard!',
  },
  [ApplicationStatus.REJECTED]: {
    title: 'Application Update',
    body: 'Your application status has been updated. Thank you for applying.',
  },
};

// valid status transitions for recruitment periods
const VALID_PERIOD_TRANSITIONS: Record<
  ApplicationPeriodStatus,
  ApplicationPeriodStatus[]
> = {
  [ApplicationPeriodStatus.OPEN]: [ApplicationPeriodStatus.CLOSED],
  [ApplicationPeriodStatus.CLOSED]: [
    ApplicationPeriodStatus.RESULTS_ANNOUNCED,
    ApplicationPeriodStatus.OPEN,
  ],
  [ApplicationPeriodStatus.RESULTS_ANNOUNCED]: [],
};

@Injectable()
export class RecruitmentService {
  constructor(
    @InjectRepository(ApplicationPeriod)
    private readonly periodRepo: Repository<ApplicationPeriod>,

    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    private readonly usersService: UsersService,
    private readonly firebaseService: FirebaseService,

    @InjectPinoLogger(RecruitmentService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Application Period CRUD ───────────────────────────────────────────────

  async createPeriod(
    clubId: string,
    dto: CreateApplicationPeriodDto,
    userId: string,
    userRole: string,
  ): Promise<ApplicationPeriod> {
    await this.assertClubLead(clubId, userId, userRole);

    const opensAt = new Date(dto.opens_at);
    const closesAt = new Date(dto.closes_at);

    if (closesAt <= opensAt) {
      throw new BadRequestException('closes_at must be after opens_at');
    }

    const period = this.periodRepo.create({
      club_id: clubId,
      title: dto.title,
      description: dto.description ?? null,
      application_form: dto.application_form,
      opens_at: opensAt,
      closes_at: closesAt,
      max_applicants: dto.max_applicants ?? null,
      status: ApplicationPeriodStatus.OPEN,
    });

    return this.periodRepo.save(period);
  }

  async listPeriodsForClub(
    clubId: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.periodRepo.findAndCount({
      where: { club_id: clubId },
      order: { created_at: 'DESC' },
      skip,
      take: limit,
    });

    return {
      data,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  // validate status transitions instead of allowing arbitrary changes
  async updatePeriodStatus(
    periodId: string,
    dto: UpdatePeriodStatusDto,
    userId: string,
    userRole: string,
  ): Promise<ApplicationPeriod> {
    const period = await this.findPeriodOrFail(periodId);
    await this.assertClubLead(period.club_id, userId, userRole);

    const allowed = VALID_PERIOD_TRANSITIONS[period.status] ?? [];
    if (!allowed.includes(dto.status)) {
      throw new BadRequestException(
        `Cannot transition from '${period.status}' to '${dto.status}'. ` +
          `Allowed transitions: ${allowed.length > 0 ? allowed.join(', ') : 'none (terminal state)'}`,
      );
    }

    period.status = dto.status;
    return this.periodRepo.save(period);
  }

  // ── Applications ──────────────────────────────────────────────────────────

  async apply(
    periodId: string,
    dto: SubmitApplicationDto,
    userId: string,
  ): Promise<Application> {
    const period = await this.findPeriodOrFail(periodId);

    if (period.status !== ApplicationPeriodStatus.OPEN) {
      throw new BadRequestException(
        'This recruitment period is no longer accepting applications.',
      );
    }

    if (new Date() > period.closes_at) {
      throw new BadRequestException(
        'The deadline for this recruitment period has passed.',
      );
    }

    if (period.max_applicants !== null) {
      const activeCount = await this.applicationRepo.count({
        where: {
          application_period_id: periodId,
          status: Not(ApplicationStatus.REJECTED),
        },
      });
      if (activeCount >= period.max_applicants) {
        throw new BadRequestException(
          'This recruitment period has reached its maximum number of applicants.',
        );
      }
    }

    try {
      const application = this.applicationRepo.create({
        application_period_id: periodId,
        user_id: userId,
        answers: dto.answers,
        status: ApplicationStatus.PENDING,
      });
      return await this.applicationRepo.save(application);
    } catch (err: unknown) {
      const pg = err as { code?: string };
      if (pg.code === '23505') {
        throw new ConflictException(
          'You have already submitted an application for this recruitment period.',
        );
      }
      throw err;
    }
  }

  // paginated
  async getApplicationsForPeriod(
    periodId: string,
    query: ListApplicationsQueryDto,
    userId: string,
    userRole: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Application>> {
    const period = await this.findPeriodOrFail(periodId);
    await this.assertClubLead(period.club_id, userId, userRole);

    return paginateRepository(
      this.applicationRepo,
      {
        where: {
          application_period_id: periodId,
          ...(query.status ? { status: query.status } : {}),
        },
        relations: ['applicant'],
        order: { created_at: 'ASC' },
      },
      page,
      limit,
    );
  }

  async updateApplicationStatus(
    applicationId: string,
    dto: UpdateApplicationStatusDto,
    callerId: string,
    callerRole: string,
  ): Promise<Application> {
    const application = await this.applicationRepo.findOne({
      where: { id: applicationId },
      relations: ['period'],
    });
    if (!application) {
      throw new NotFoundException('Application not found');
    }

    await this.assertClubLead(application.period.club_id, callerId, callerRole);

    application.status = dto.status;
    application.reviewer_note = dto.reviewer_note ?? application.reviewer_note;
    application.reviewed_by = callerId;
    application.reviewed_at = new Date();

    const saved = await this.applicationRepo.save(application);

    void this.sendStatusPush(
      application.user_id,
      dto.status,
      application.period.title,
    );

    return saved;
  }

  // paginated
  async getMyApplications(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Application>> {
    return paginateRepository(
      this.applicationRepo,
      {
        where: { user_id: userId },
        relations: ['period', 'period.club'],
        order: { created_at: 'DESC' },
      },
      page,
      limit,
    );
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findPeriodOrFail(periodId: string): Promise<ApplicationPeriod> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) throw new NotFoundException('Recruitment period not found');
    return period;
  }

  private async assertClubLead(
    clubId: string,
    userId: string,
    userRole: string,
  ): Promise<void> {
    if (userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN) {
      return;
    }

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: MembershipRole.LEAD },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Only club leads or admins can perform this action.',
      );
    }
  }

  private async sendStatusPush(
    userId: string,
    status: ApplicationStatus,
    periodTitle: string,
  ): Promise<void> {
    try {
      const token = await this.usersService.getFcmToken(userId);
      if (!token) return;

      const { title, body } = STATUS_NOTIFICATION[status];
      await this.firebaseService.sendToDevice(token, title, body, {
        type: 'recruitment_status_update',
        periodTitle,
        status,
      });
    } catch (err: unknown) {
      this.logger.warn(
        { err, userId, status },
        'FCM push failed for recruitment status update',
      );
    }
  }
}
