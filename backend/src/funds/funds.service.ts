import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  FindOptionsWhere,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LedgerEntry } from './entities/ledger-entry.entity';
import { BudgetLine } from './entities/budget-line.entity';
import { Reimbursement } from './entities/reimbursement.entity';
import {
  DecideReimbursementDto,
  LedgerEntryDto,
  LedgerQueryDto,
  ReimbursementDto,
  SaveBudgetDto,
} from './dto/funds.dto';
import { toCsv } from './csv';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { assertModuleEnabled, ClubModule } from '../clubs/club-settings';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { RegistrationsService } from '../registrations/registrations.service';
import { InboxService } from '../inbox/inbox.service';
import { ownPrivateFile } from '../upload/upload.service';
import { CollegesService } from '../colleges/colleges.service';

type Access = {
  membership: ClubMembership;
  treasurer: boolean;
  organiser: boolean;
};

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/**
 * A club's money without a payment gateway: UPI payments checked by the
 * treasurer, a ledger, event budgets and reimbursements. "Treasurer" means a
 * lead, or a member the leads have trusted with the club's funds.
 */
@Injectable()
export class FundsService {
  constructor(
    @InjectRepository(LedgerEntry)
    private readonly ledgerRepo: Repository<LedgerEntry>,
    @InjectRepository(BudgetLine)
    private readonly budgetRepo: Repository<BudgetLine>,
    @InjectRepository(Reimbursement)
    private readonly reimbursementRepo: Repository<Reimbursement>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    @InjectRepository(Club)
    private readonly clubRepo: Repository<Club>,
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly registrations: RegistrationsService,
    private readonly inbox: InboxService,
    private readonly colleges: CollegesService,
    @InjectPinoLogger(FundsService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Overview ─────────────────────────────────────────────────────────────

  async summary(clubId: string, userId: string) {
    await this.assertTreasurer(clubId, userId);
    const club = await this.findClub(clubId);
    const totals: Array<{ kind: string; total: string }> = await this.ledgerRepo
      .createQueryBuilder('l')
      .select('l.kind', 'kind')
      .addSelect('COALESCE(SUM(l.amount_paise), 0)', 'total')
      .where('l.club_id = :clubId', { clubId })
      .groupBy('l.kind')
      .getRawMany();
    const sum = (k: string) =>
      Number(totals.find((t) => t.kind === k)?.total ?? 0);
    const [toCheck, waiting, claims] = await Promise.all([
      this.pendingQuery(clubId)
        .andWhere('r.payment_utr IS NOT NULL')
        .getCount(),
      this.pendingQuery(clubId).andWhere('r.payment_utr IS NULL').getCount(),
      this.reimbursementRepo.count({
        where: { club_id: clubId, status: In(['pending', 'approved']) },
      }),
    ]);
    return {
      funds_enabled: (club.settings?.modules?.funds ?? false) === true,
      upi_id: club.settings?.upi_id ?? null,
      income_paise: sum('income'),
      expense_paise: sum('expense'),
      balance_paise: sum('income') - sum('expense'),
      payments_to_check: toCheck,
      payments_waiting: waiting,
      reimbursements_open: claims,
    };
  }

  // ── Ledger ───────────────────────────────────────────────────────────────

  async listLedger(clubId: string, q: LedgerQueryDto, userId: string) {
    await this.assertTreasurer(clubId, userId);
    const entries = await this.ledgerRepo.find({
      where: this.ledgerWhere(clubId, q),
      relations: ['event', 'creator'],
      order: { occurred_on: 'DESC', created_at: 'DESC' },
      take: 2000,
    });
    return entries.map((e) => ({
      id: e.id,
      kind: e.kind,
      category: e.category,
      amount_paise: e.amount_paise,
      description: e.description,
      occurred_on: e.occurred_on,
      receipt_url: e.receipt_url,
      source: e.source,
      event: e.event ? { id: e.event.id, title: e.event.title } : null,
      created_by: e.creator ? { id: e.creator.id, name: e.creator.name } : null,
      created_at: e.created_at,
    }));
  }

  async addEntry(clubId: string, dto: LedgerEntryDto, userId: string) {
    await this.assertTreasurer(clubId, userId);
    const club = await this.findClub(clubId);
    assertModuleEnabled(club.settings, ClubModule.FUNDS);
    if (dto.event_id) await this.assertClubEvent(clubId, dto.event_id);
    const saved = await this.ledgerRepo.save(
      this.ledgerRepo.create({
        club_id: clubId,
        event_id: dto.event_id ?? null,
        kind: dto.kind,
        category: dto.category.trim(),
        amount_paise: dto.amount_paise,
        description: dto.description.trim(),
        occurred_on: dto.occurred_on.slice(0, 10),
        receipt_url: dto.receipt_url ? ownPrivateFile(dto.receipt_url) : null,
        source: 'manual',
        created_by: userId,
      }),
    );
    return saved;
  }

  /** Only hand-written lines can be removed; payments and reimbursements are history. */
  async deleteEntry(entryId: string, userId: string) {
    const entry = await this.ledgerRepo.findOne({ where: { id: entryId } });
    if (!entry) throw new NotFoundException('Ledger entry not found');
    await this.assertTreasurer(entry.club_id, userId);
    if (entry.source !== 'manual') {
      throw new BadRequestException(
        'Entries posted by a payment or reimbursement can’t be deleted. Add a correcting entry instead.',
      );
    }
    await this.ledgerRepo.delete({ id: entryId });
  }

  async ledgerCsv(clubId: string, q: LedgerQueryDto, userId: string) {
    const rows = await this.listLedger(clubId, q, userId);
    const club = await this.findClub(clubId);
    const csv = toCsv([
      [
        'Date',
        'Type',
        'Category',
        'Amount (₹)',
        'Description',
        'Event',
        'Source',
        'Recorded by',
      ],
      ...rows.map((r) => [
        r.occurred_on,
        r.kind,
        r.category,
        (r.amount_paise / 100).toFixed(2),
        r.description,
        r.event?.title ?? '',
        r.source,
        r.created_by?.name ?? '',
      ]),
    ]);
    const slug = club.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return { csv, filename: `${slug || 'club'}-ledger.csv` };
  }

  // ── UPI payments to check ──────────────────────────────────────────────────

  async pendingPayments(clubId: string, userId: string) {
    await this.assertTreasurer(clubId, userId);
    const rows = await this.pendingQuery(clubId)
      .leftJoinAndSelect('r.user', 'u')
      .orderBy('r.utr_submitted_at', 'ASC', 'NULLS LAST')
      .addOrderBy('r.registered_at', 'ASC')
      .getMany();
    return rows.map((r) => ({
      id: r.id,
      event: {
        id: r.event.id,
        title: r.event.title,
        start_time: r.event.start_time,
      },
      user: r.user
        ? {
            id: r.user.id,
            name: r.user.name,
            email: r.user.email,
            roll_number: r.user.roll_number,
          }
        : null,
      amount_paise: Math.round(
        Number(r.price_at_registration ?? r.event.price) * 100,
      ),
      ref: r.payment_ref,
      utr: r.payment_utr,
      utr_submitted_at: r.utr_submitted_at,
      note: r.payment_note,
      registered_at: r.registered_at,
    }));
  }

  /**
   * The treasurer has matched these payments against the bank statement:
   * tickets are issued and each payment goes into the ledger, all at once.
   */
  async confirmPayments(clubId: string, ids: string[], userId: string) {
    await this.assertTreasurer(clubId, userId);
    const issued: Array<{ registration: Registration; event: Event }> = [];
    const skipped: string[] = [];

    for (const id of [...new Set(ids)]) {
      try {
        const done = await this.dataSource.transaction(async (manager) => {
          const repo = manager.getRepository(Registration);
          const reg = await repo.findOne({
            where: { id },
            lock: { mode: 'pessimistic_write' },
          });
          if (
            !reg ||
            reg.payment_method !== 'UPI' ||
            reg.status !== RegistrationStatus.PENDING_PAYMENT
          ) {
            return null;
          }
          const event = await manager
            .getRepository(Event)
            .findOne({ where: { id: reg.event_id } });
          if (!event || event.club_id !== clubId) return null;

          this.registrations.stampTicket(reg);
          reg.payment_confirmed_at = new Date();
          reg.payment_confirmed_by = userId;
          reg.payment_note = null;
          await repo.save(reg);

          const payer = await manager.getRepository(User).findOne({
            where: { id: reg.user_id },
            select: { id: true, name: true },
          });
          const amount = Math.round(
            Number(reg.price_at_registration ?? event.price) * 100,
          );
          await manager.getRepository(LedgerEntry).save(
            manager.getRepository(LedgerEntry).create({
              club_id: clubId,
              event_id: event.id,
              kind: 'income',
              category: 'Registration fees',
              amount_paise: amount,
              description: `${payer?.name ?? 'Registration'} · ${reg.payment_ref}${reg.payment_utr ? ` · UTR ${reg.payment_utr}` : ' · no UTR'}`,
              occurred_on: await this.today(clubId),
              source: 'registration',
              source_id: reg.id,
              created_by: userId,
            }),
          );
          return { registration: reg, event };
        });
        if (done) issued.push(done);
        else skipped.push(id);
      } catch (err) {
        this.logger.error({ err, id }, 'Could not confirm a payment');
        skipped.push(id);
      }
    }

    for (const { registration, event } of issued) {
      this.registrations.deliverTicket(registration, event);
      void this.inbox.notify(registration.user_id, {
        kind: 'payment_confirmed',
        title: `Payment received: ${event.title}`,
        body: 'Your ticket is ready.',
        link: `/tickets/${registration.id}`,
      });
    }
    return { confirmed: issued.length, skipped };
  }

  /** The payment wasn't found: the payer is asked to check and resend the reference. */
  async rejectPayment(
    clubId: string,
    registrationId: string,
    reason: string,
    userId: string,
  ) {
    await this.assertTreasurer(clubId, userId);
    const reg = await this.registrationRepo.findOne({
      where: { id: registrationId },
      relations: ['event'],
    });
    if (
      !reg ||
      reg.event?.club_id !== clubId ||
      reg.payment_method !== 'UPI' ||
      reg.status !== RegistrationStatus.PENDING_PAYMENT
    ) {
      throw new NotFoundException('No payment waiting with that id.');
    }
    await this.registrationRepo.update(
      { id: reg.id },
      {
        payment_utr: null,
        utr_submitted_at: null,
        payment_note: reason.trim(),
        // Restart the hold so they have time to sort it out.
        reviewed_at: new Date(),
      },
    );
    void this.inbox.notify(reg.user_id, {
      kind: 'payment_not_found',
      title: `We couldn’t match your payment for ${reg.event.title}`,
      body: reason.trim(),
      link: `/tickets/${reg.id}`,
    });
    return { ok: true };
  }

  // ── Budgets ─────────────────────────────────────────────────────────────

  /** Planned against actual, per category. The core team and treasurers can see it. */
  async getBudget(eventId: string, userId: string) {
    const event = await this.findEvent(eventId);
    const access = await this.access(event.club_id, userId);
    if (!access || (!access.organiser && !access.treasurer)) {
      throw new ForbiddenException('Only the core team can see the budget.');
    }
    const [lines, actuals] = await Promise.all([
      this.budgetRepo.find({
        where: { event_id: eventId },
        order: { position: 'ASC' },
      }),
      this.ledgerRepo
        .createQueryBuilder('l')
        .select('l.kind', 'kind')
        .addSelect('l.category', 'category')
        .addSelect('SUM(l.amount_paise)', 'total')
        .where('l.event_id = :eventId', { eventId })
        .groupBy('l.kind')
        .addGroupBy('l.category')
        .getRawMany<{
          kind: 'income' | 'expense';
          category: string;
          total: string;
        }>(),
    ]);
    const key = (k: string, c: string) => `${k}:${c.toLowerCase()}`;
    const actual = new Map(
      actuals.map((a) => [key(a.kind, a.category), Number(a.total)]),
    );
    const rows = lines.map((l) => ({
      id: l.id,
      kind: l.kind,
      category: l.category,
      note: l.note,
      planned_paise: l.planned_paise,
      actual_paise: actual.get(key(l.kind, l.category)) ?? 0,
    }));
    // Money recorded under a category the budget didn't plan for.
    const planned = new Set(lines.map((l) => key(l.kind, l.category)));
    const unplanned = actuals
      .filter((a) => !planned.has(key(a.kind, a.category)))
      .map((a) => ({
        kind: a.kind,
        category: a.category,
        actual_paise: Number(a.total),
      }));
    const total = (kind: string, field: 'planned_paise' | 'actual_paise') =>
      rows.filter((r) => r.kind === kind).reduce((s, r) => s + r[field], 0) +
      (field === 'actual_paise'
        ? unplanned
            .filter((u) => u.kind === kind)
            .reduce((s, u) => s + u.actual_paise, 0)
        : 0);
    return {
      can_edit: access.organiser || access.treasurer,
      lines: rows,
      unplanned,
      totals: {
        planned_income: total('income', 'planned_paise'),
        planned_expense: total('expense', 'planned_paise'),
        actual_income: total('income', 'actual_paise'),
        actual_expense: total('expense', 'actual_paise'),
      },
    };
  }

  async saveBudget(eventId: string, dto: SaveBudgetDto, userId: string) {
    const event = await this.findEvent(eventId);
    const access = await this.access(event.club_id, userId);
    if (!access || (!access.organiser && !access.treasurer)) {
      throw new ForbiddenException('Only the core team can plan the budget.');
    }
    const club = await this.findClub(event.club_id);
    assertModuleEnabled(club.settings, ClubModule.FUNDS);
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(BudgetLine);
      await repo.delete({ event_id: eventId });
      if (dto.lines.length) {
        await repo.save(
          dto.lines.map((l, i) =>
            repo.create({
              event_id: eventId,
              kind: l.kind,
              category: l.category.trim(),
              planned_paise: l.planned_paise,
              note: l.note?.trim() || null,
              position: i,
            }),
          ),
        );
      }
    });
    return this.getBudget(eventId, userId);
  }

  // ── Reimbursements ───────────────────────────────────────────────────────

  async requestReimbursement(
    clubId: string,
    dto: ReimbursementDto,
    userId: string,
  ) {
    const access = await this.access(clubId, userId);
    if (!access)
      throw new ForbiddenException('Only club members can claim expenses.');
    const club = await this.findClub(clubId);
    assertModuleEnabled(club.settings, ClubModule.FUNDS);
    if (dto.event_id) await this.assertClubEvent(clubId, dto.event_id);
    const saved = await this.reimbursementRepo.save(
      this.reimbursementRepo.create({
        club_id: clubId,
        event_id: dto.event_id ?? null,
        requester_id: userId,
        amount_paise: dto.amount_paise,
        category: dto.category.trim(),
        description: dto.description.trim(),
        receipt_url: dto.receipt_url ? ownPrivateFile(dto.receipt_url) : null,
      }),
    );
    const treasurers = await this.treasurerIds(clubId);
    void this.inbox.notify(
      treasurers.filter((t) => t !== userId),
      {
        kind: 'reimbursement_requested',
        title: `Expense claim: ${rupees(dto.amount_paise)}`,
        body: dto.description.trim(),
        link: `/manage/clubs/${clubId}/funds?tab=claims`,
      },
    );
    return saved;
  }

  /** Treasurers see every claim; others see their own. */
  async listReimbursements(clubId: string, userId: string) {
    const access = await this.access(clubId, userId);
    if (!access)
      throw new ForbiddenException('Only club members can see claims.');
    const where: FindOptionsWhere<Reimbursement> = access.treasurer
      ? { club_id: clubId }
      : { club_id: clubId, requester_id: userId };
    const rows = await this.reimbursementRepo.find({
      where,
      relations: ['requester', 'event'],
      order: { created_at: 'DESC' },
      take: 500,
    });
    return {
      can_decide: access.treasurer,
      claims: rows.map((r) => ({
        id: r.id,
        amount_paise: r.amount_paise,
        category: r.category,
        description: r.description,
        receipt_url: r.receipt_url,
        status: r.status,
        decision_note: r.decision_note,
        decided_at: r.decided_at,
        paid_at: r.paid_at,
        created_at: r.created_at,
        event: r.event ? { id: r.event.id, title: r.event.title } : null,
        requester: r.requester
          ? { id: r.requester.id, name: r.requester.name }
          : null,
      })),
    };
  }

  /** pending → approved or rejected; approved → paid, which posts the expense. */
  async decideReimbursement(
    id: string,
    dto: DecideReimbursementDto,
    userId: string,
  ) {
    const claim = await this.reimbursementRepo.findOne({ where: { id } });
    if (!claim) throw new NotFoundException('Claim not found');
    await this.assertTreasurer(claim.club_id, userId);

    const allowed: Record<string, string[]> = {
      pending: ['approved', 'rejected', 'paid'],
      approved: ['paid', 'rejected'],
    };
    if (!(allowed[claim.status] ?? []).includes(dto.status)) {
      throw new BadRequestException(
        `A ${claim.status} claim can’t be marked ${dto.status}.`,
      );
    }
    // Another treasurer settles your own claim, when the club has one.
    if (
      claim.requester_id === userId &&
      dto.status !== 'rejected' &&
      (await this.treasurerIds(claim.club_id)).length > 1
    ) {
      throw new ForbiddenException(
        'Another treasurer has to settle your own claim.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const now = new Date();
      claim.status = dto.status;
      claim.decided_by = userId;
      claim.decided_at = now;
      if (dto.note !== undefined) claim.decision_note = dto.note.trim() || null;
      if (dto.status === 'paid') {
        claim.paid_at = now;
        const requester = claim.requester_id
          ? await manager.getRepository(User).findOne({
              where: { id: claim.requester_id },
              select: { id: true, name: true },
            })
          : null;
        await manager.getRepository(LedgerEntry).save(
          manager.getRepository(LedgerEntry).create({
            club_id: claim.club_id,
            event_id: claim.event_id,
            kind: 'expense',
            category: claim.category,
            amount_paise: claim.amount_paise,
            description:
              `Reimbursed ${requester?.name ?? 'a member'}: ${claim.description}`.slice(
                0,
                300,
              ),
            occurred_on: await this.today(claim.club_id),
            receipt_url: claim.receipt_url,
            source: 'reimbursement',
            source_id: claim.id,
            created_by: userId,
          }),
        );
      }
      await manager.getRepository(Reimbursement).save(claim);
    });

    if (claim.requester_id && claim.requester_id !== userId) {
      const words = {
        approved: 'approved',
        rejected: 'turned down',
        paid: 'paid',
      }[dto.status];
      void this.inbox.notify(claim.requester_id, {
        kind: `reimbursement_${dto.status}`,
        title: `Your ${rupees(claim.amount_paise)} claim was ${words}`,
        body: claim.decision_note ?? claim.description,
        link: `/clubs/${claim.club_id}`,
      });
    }
    return claim;
  }

  // ── Treasurers ───────────────────────────────────────────────────────────

  /** Leads choose who else may handle money. */
  async setTreasurer(
    clubId: string,
    memberId: string,
    allowed: boolean,
    userId: string,
  ) {
    const me = await this.access(clubId, userId);
    if (me?.membership.role !== MembershipRole.LEAD) {
      throw new ForbiddenException(
        'Only club leads can choose who handles money.',
      );
    }
    const target = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: memberId, deleted_at: IsNull() },
    });
    if (!target) throw new NotFoundException('Not a member of this club');
    if (allowed && !CORE_ROLES.includes(target.role)) {
      throw new BadRequestException('Make them part of the core team first.');
    }
    target.can_manage_funds = allowed;
    await this.membershipRepo.save(target);
    return { user_id: memberId, can_manage_funds: allowed };
  }

  // ── helpers ──

  private pendingQuery(clubId: string) {
    return this.registrationRepo
      .createQueryBuilder('r')
      .innerJoinAndSelect('r.event', 'e')
      .where('e.club_id = :clubId', { clubId })
      .andWhere('r.payment_method = :upi', { upi: 'UPI' })
      .andWhere('r.status = :status', {
        status: RegistrationStatus.PENDING_PAYMENT,
      });
  }

  private ledgerWhere(
    clubId: string,
    q: LedgerQueryDto,
  ): FindOptionsWhere<LedgerEntry> {
    const where: FindOptionsWhere<LedgerEntry> = { club_id: clubId };
    if (q.event_id) where.event_id = q.event_id;
    if (q.from && q.to)
      where.occurred_on = Between(q.from.slice(0, 10), q.to.slice(0, 10));
    else if (q.from) where.occurred_on = MoreThanOrEqual(q.from.slice(0, 10));
    else if (q.to) where.occurred_on = LessThanOrEqual(q.to.slice(0, 10));
    return where;
  }

  /** Today in the club's college's time zone, as yyyy-mm-dd. */
  private async today(clubId: string): Promise<string> {
    const { timezone } = await this.colleges.forClub(clubId);
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(
      new Date(),
    );
  }

  private async access(clubId: string, userId: string): Promise<Access | null> {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, deleted_at: IsNull() },
    });
    if (!membership) return null;
    return {
      membership,
      treasurer:
        membership.role === MembershipRole.LEAD || membership.can_manage_funds,
      organiser: CORE_ROLES.includes(membership.role),
    };
  }

  private async assertTreasurer(clubId: string, userId: string) {
    const access = await this.access(clubId, userId);
    if (!access?.treasurer) {
      throw new ForbiddenException(
        'Only the club’s leads and treasurers can do this.',
      );
    }
    return access;
  }

  private async treasurerIds(clubId: string): Promise<string[]> {
    const rows = await this.membershipRepo.find({
      where: [
        { club_id: clubId, role: MembershipRole.LEAD, deleted_at: IsNull() },
        { club_id: clubId, can_manage_funds: true, deleted_at: IsNull() },
      ],
      select: { user_id: true },
    });
    return [...new Set(rows.map((r) => r.user_id))];
  }

  private async findClub(clubId: string) {
    const club = await this.clubRepo.findOne({ where: { id: clubId } });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  private async findEvent(eventId: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async assertClubEvent(clubId: string, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.club_id !== clubId) {
      throw new BadRequestException('That event belongs to another club.');
    }
  }
}
