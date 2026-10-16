import { IntegrationsService } from '../integrations/integrations.service';
import { InboxService } from '../inbox/inbox.service';
import {
  FormQuestion,
  validateAnswers,
  validateForm,
} from '../common/forms/form';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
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
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';

import { Club } from '../clubs/entities/club.entity';
import { assertModuleEnabled, ClubModule } from '../clubs/club-settings';
import { CreateApplicationPeriodDto } from './dto/create-application-period.dto';
import { SubmitApplicationDto } from './dto/submit-application.dto';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto';
import { UpdatePeriodStatusDto } from './dto/update-period-status.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';

/** Inbox copy for each application status change. */
const STATUS_NOTIFICATION: Record<
  ApplicationStatus,
  { title: string; body: string }
> = {
  [ApplicationStatus.PENDING]: {
    title: 'Application Received',
    body: 'Your application has been received and is under review.',
  },
  [ApplicationStatus.SHORTLISTED]: {
    title: "You've been shortlisted",
    body: 'Congratulations! Your application has been shortlisted. Stay tuned for next steps.',
  },
  [ApplicationStatus.ACCEPTED]: {
    title: 'Your application was accepted',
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

    @InjectRepository(Club)
    private readonly clubRepo: Repository<Club>,

    private readonly inbox: InboxService,
    private readonly integrations: IntegrationsService,

    @InjectPinoLogger(RecruitmentService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Application Period CRUD ───────────────────────────────────────────────

  async createPeriod(
    clubId: string,
    dto: CreateApplicationPeriodDto,
    userId: string,
  ): Promise<ApplicationPeriod> {
    await this.assertClubLead(clubId, userId);
    await this.assertRecruitmentOn(clubId);

    const opensAt = new Date(dto.opens_at);
    const closesAt = new Date(dto.closes_at);

    if (closesAt <= opensAt) {
      throw new BadRequestException('closes_at must be after opens_at');
    }

    const period = this.periodRepo.create({
      club_id: clubId,
      title: dto.title,
      description: dto.description ?? null,
      application_form: validateForm(dto.application_form),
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
  ): Promise<ApplicationPeriod> {
    const period = await this.findPeriodOrFail(periodId);
    await this.assertClubLead(period.club_id, userId);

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

    await this.assertRecruitmentOn(period.club_id);

    if (new Date() < period.opens_at) {
      throw new BadRequestException('Applications have not opened yet.');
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
        answers: validateAnswers(
          period.application_form as FormQuestion[],
          dto.answers,
        ),
        status: ApplicationStatus.PENDING,
      });
      const saved = await this.applicationRepo.save(application);
      void this.emitApplication(period, saved.id);
      return saved;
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
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Application>> {
    const period = await this.findPeriodOrFail(periodId);
    await this.assertClubLead(period.club_id, userId);

    const result = await paginateRepository(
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
    // Reviewers see who applied, not the account's bookkeeping.
    for (const a of result.data) {
      const u = a.applicant;
      a.applicant = {
        id: u.id,
        name: u.name,
        email: u.email,
        avatar_url: u.avatar_url,
        department: u.department,
        batch_year: u.batch_year,
        roll_number: u.roll_number,
        programme: u.programme,
      } as Application['applicant'];
    }
    return result;
  }

  async updateApplicationStatus(
    applicationId: string,
    dto: UpdateApplicationStatusDto,
    callerId: string,
  ): Promise<Application> {
    const application = await this.applicationRepo.findOne({
      where: { id: applicationId },
      relations: ['period'],
    });
    if (!application) {
      throw new NotFoundException('Application not found');
    }

    await this.assertClubLead(application.period.club_id, callerId);

    application.status = dto.status;
    application.reviewer_note = dto.reviewer_note ?? application.reviewer_note;
    application.reviewed_by = callerId;
    application.reviewed_at = new Date();

    const saved = await this.applicationRepo.save(application);

    // Accepting someone makes them a member.
    if (dto.status === ApplicationStatus.ACCEPTED) {
      const existing = await this.membershipRepo.findOne({
        where: {
          club_id: application.period.club_id,
          user_id: application.user_id,
        },
      });
      if (!existing) {
        await this.membershipRepo.save(
          this.membershipRepo.create({
            club_id: application.period.club_id,
            user_id: application.user_id,
            role: MembershipRole.MEMBER,
          }),
        );
      }
    }

    const { title, body } = STATUS_NOTIFICATION[dto.status];
    void this.inbox.notify(application.user_id, {
      kind: `application_${dto.status.toLowerCase()}`,
      title: `${title}: ${application.period.title}`,
      body,
      link:
        dto.status === ApplicationStatus.ACCEPTED
          ? `/clubs/${application.period.club_id}`
          : '/recruitment',
    });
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
        // Skip rounds whose club has been deleted.
        where: { user_id: userId, period: { club: { id: Not(IsNull()) } } },
        relations: ['period', 'period.club'],
        order: { created_at: 'DESC' },
      },
      page,
      limit,
    );
  }

  /** Tells the club's webhooks about a new application. */
  private async emitApplication(
    period: ApplicationPeriod,
    applicationId: string,
  ) {
    try {
      const app = await this.applicationRepo.findOne({
        where: { id: applicationId },
        relations: ['applicant'],
      });
      if (!app) return;
      await this.integrations.emit(period.club_id, 'recruitment.application', {
        application: {
          id: app.id,
          status: app.status,
          created_at: app.created_at,
          answers: app.answers,
        },
        round: { id: period.id, title: period.title },
        applicant: app.applicant
          ? {
              name: app.applicant.name,
              email: app.applicant.email,
              roll_number: app.applicant.roll_number,
            }
          : null,
      });
    } catch (err) {
      this.logger.error({ err }, 'Could not send the recruitment webhook');
    }
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findPeriodOrFail(periodId: string): Promise<ApplicationPeriod> {
    const period = await this.periodRepo.findOne({ where: { id: periodId } });
    if (!period) throw new NotFoundException('Recruitment period not found');
    return period;
  }

  private async assertRecruitmentOn(clubId: string): Promise<void> {
    const club = await this.clubRepo.findOne({
      where: { id: clubId },
      select: { id: true, settings: true },
    });
    if (!club) throw new NotFoundException('Club not found');
    assertModuleEnabled(club.settings, ClubModule.RECRUITMENT);
  }

  private async assertClubLead(clubId: string, userId: string): Promise<void> {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: In(CORE_ROLES) },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Only the club leads and core team can do this.',
      );
    }
  }
}
