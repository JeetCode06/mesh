import { IntegrationsService } from '../integrations/integrations.service';
import {
  isEventClubMember,
  isEventOrganiser,
} from '../events/event-organisers';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import {
  Repository,
  DataSource,
  EntityManager,
  In,
  IsNull,
  Not,
} from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import { Registration } from './entities/registration.entity';
import { Waitlist } from './entities/waitlist.entity';
import { CreateRegistrationDto } from './dto/create-registration.dto';
import {
  Event,
  EventStatus,
  EventVisibility,
} from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { validateAnswers } from '../common/forms/form';
import { Club } from '../clubs/entities/club.entity';
import { ClubModule, isModuleEnabled } from '../clubs/club-settings';
import {
  makePaymentRef,
  normaliseUtr,
  UPI_HOLD_HOURS,
  upiLink,
} from './upi-payment';
import { InboxService } from '../inbox/inbox.service';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UsersService } from '../users/users.service';
import {
  TeamMember,
  TeamMemberStatus,
} from '../teams/entities/team-member.entity';
import { EmailService } from '../email/email.service';
import { RedisService } from '../redis/redis.service';
import { RemindersService } from '../reminders/reminders.service';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';
import { assertCanAttend } from '../events/event-audience';

const qrCacheKey = (hash: string): string => `qr:${hash}`;
const qrCacheTtl = (eventEndTime: Date): number =>
  Math.max(0, Math.floor((eventEndTime.getTime() - Date.now()) / 1000));

type CreateResult = Registration | { message: string; position: number };

/**
 * There is one row per person per event. Someone coming back after
 * cancelling gets their old row back, wiped clean, rather than a second one.
 */
async function freshRow(
  manager: EntityManager,
  existing: Registration | null,
  eventId: string,
  userId: string,
): Promise<Registration> {
  const repo = manager.getRepository(Registration);
  if (!existing) return repo.create({ event_id: eventId, user_id: userId });
  const now = new Date();
  // registered_at is set on insert only, so move it on explicitly.
  await manager.query(
    `UPDATE registrations SET registered_at = $2 WHERE id = $1`,
    [existing.id, now],
  );
  return Object.assign(existing, {
    status: RegistrationStatus.PENDING,
    registered_at: now,
    qr_code_hash: null,
    qr_salt: null,
    razorpay_order_id: null,
    team_id: null,
    checked_in_at: null,
    payment_method: 'FREE',
    price_at_registration: null,
    payment_ref: null,
    payment_utr: null,
    utr_submitted_at: null,
    payment_confirmed_at: null,
    payment_confirmed_by: null,
    payment_note: null,
    answers: null,
    form_snapshot: null,
    reviewed_at: null,
  } as unknown as Partial<Registration>);
}

/** Capacity 0 means unlimited. */
const isFull = (event: Event) =>
  event.capacity > 0 && event.registered_count >= event.capacity;

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,
    @InjectRepository(Waitlist)
    private readonly waitlistRepo: Repository<Waitlist>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
    private readonly redisService: RedisService,
    private readonly remindersService: RemindersService,
    private readonly inbox: InboxService,
    private readonly integrations: IntegrationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // QR hash via HMAC-SHA256
  // ---------------------------------------------------------------------------
  private generateQrSalt(): string {
    // generate random salt for non-deterministic QR hash
    return crypto.randomBytes(16).toString('hex');
  }

  private generateQrHash(
    registrationId: string,
    userId: string,
    eventId: string,
    qrSalt: string,
  ): string {
    const qrSecret = this.configService.getOrThrow<string>('QR_SECRET');
    return crypto
      .createHmac('sha256', qrSecret)
      .update(`${registrationId}.${userId}.${eventId}.${qrSalt}`)
      .digest('hex');
  }

  /**
   * Generates a QR code data URL from the hash for embedding in emails.
   * previously sent the raw hex hash as qrCodeUrl, which
   * rendered a broken <img src="a1b2c3..."> in the email template.
   */
  private async generateQrDataUrl(qrHash: string): Promise<string> {
    try {
      return await QRCode.toDataURL(qrHash, { width: 300, margin: 2 });
    } catch {
      // Fallback: return the hash itself (email will show broken image,
      // but the registration still succeeds — never block on QR generation)
      return qrHash;
    }
  }

  async create(
    dto: CreateRegistrationDto,
    userId: string,
  ): Promise<CreateResult> {
    const { eventId, teamId } = dto;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let confirmed: { registration: Registration; event: Event } | null = null;
    let created: Registration;

    try {
      const eventRepo = queryRunner.manager.getRepository(Event);
      const registrationRepo = queryRunner.manager.getRepository(Registration);
      const waitlistRepo = queryRunner.manager.getRepository(Waitlist);

      const event = await eventRepo.findOne({
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) throw new NotFoundException('Event not found');

      if (event.status !== EventStatus.PUBLISHED) {
        throw new BadRequestException('Registrations are not open.');
      }
      if (event.end_time && new Date(event.end_time) < new Date()) {
        throw new BadRequestException('This event has already ended.');
      }
      // Their college must be among those the event is open to.
      await assertCanAttend(queryRunner.manager, event, userId);
      if (event.visibility === EventVisibility.MEMBERS) {
        // Members of the host club and of co-hosting clubs.
        if (!(await isEventClubMember(queryRunner.manager, event, userId))) {
          throw new ForbiddenException(
            'This event is open to club members only.',
          );
        }
      }

      const existing = await registrationRepo.findOne({
        where: { event_id: eventId, user_id: userId },
      });
      if (existing && existing.status !== RegistrationStatus.CANCELLED) {
        throw new ConflictException(
          'You are already registered for this event',
        );
      }

      // The team comes from the person's accepted team for this event,
      // never from the client alone.
      let teamIdForRow: string | null = null;
      if (event.allow_teams) {
        const membership = await queryRunner.manager
          .getRepository(TeamMember)
          .createQueryBuilder('tm')
          .innerJoin('tm.team', 't')
          .where('tm.user_id = :userId', { userId })
          .andWhere('t.event_id = :eventId', { eventId })
          .andWhere('tm.status = :status', {
            status: TeamMemberStatus.ACCEPTED,
          })
          .getOne();
        teamIdForRow = membership?.team_id ?? null;
      }
      if (teamId && teamId !== teamIdForRow) {
        throw new BadRequestException('You are not in that team.');
      }

      const form = event.registration_form ?? [];
      const formFields = form.length
        ? { answers: validateAnswers(form, dto.answers), form_snapshot: form }
        : { answers: null, form_snapshot: null };

      const row = () =>
        freshRow(queryRunner.manager, existing, eventId, userId).then((r) =>
          Object.assign(r, { team_id: teamIdForRow, ...formFields }),
        );

      // Organiser approval comes first; capacity is checked on approval.
      if (event.requires_approval) {
        created = await registrationRepo.save(
          Object.assign(await row(), {
            status: RegistrationStatus.AWAITING_APPROVAL,
          }),
        );
        await queryRunner.commitTransaction();
        void this.emitRegistered(created);
        return created;
      }

      if (isFull(event)) {
        const existingWaitlist = await waitlistRepo.findOne({
          where: { event_id: eventId, user_id: userId },
        });
        if (existingWaitlist)
          throw new ConflictException('You are already on the waitlist');

        const lastInLine = await waitlistRepo.findOne({
          where: { event_id: eventId },
          order: { position: 'DESC' },
        });
        const position = lastInLine ? lastInLine.position + 1 : 1;
        await waitlistRepo.save(
          waitlistRepo.create({ event_id: eventId, user_id: userId, position }),
        );
        await queryRunner.commitTransaction();
        return {
          message: 'Event sold out. You have been added to the waitlist.',
          position,
        };
      }

      if (Number(event.price) === 0) {
        const registration = await this.confirmFree(
          queryRunner.manager,
          event,
          await row(),
        );
        confirmed = { registration, event };
        created = registration;
      } else {
        created = await this.beginPayment(
          queryRunner.manager,
          event,
          await row(),
        );
      }

      await queryRunner.commitTransaction();
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }

    if (confirmed) this.afterConfirmed(confirmed.registration, confirmed.event);
    void this.emitRegistered(created);
    return created;
  }

  /** Tells the host club's webhooks about a new registration. */
  private async emitRegistered(created: CreateResult) {
    if (!('id' in created)) return; // waitlisted
    try {
      const reg = await this.registrationRepo.findOne({
        where: { id: created.id },
        relations: ['event', 'user'],
      });
      if (!reg?.event) return;
      await this.integrations.emit(reg.event.club_id, 'registration.created', {
        registration: {
          id: reg.id,
          status: reg.status,
          registered_at: reg.registered_at,
          answers: reg.answers,
          team_id: reg.team_id,
        },
        event: { id: reg.event.id, title: reg.event.title },
        attendee: reg.user
          ? {
              name: reg.user.name,
              email: reg.user.email,
              roll_number: reg.user.roll_number,
            }
          : null,
      });
    } catch (err) {
      this.logger.error('Could not send the registration webhook', err);
    }
  }

  /**
   * Takes a seat and confirms a free registration atomically: the event's
   * counter only moves if a seat is free, inside the caller's transaction.
   */
  /** Takes a seat atomically, or refuses when the event is full. */
  private async holdSeat(manager: EntityManager, event: Event): Promise<void> {
    const result: unknown = await manager.query(
      `UPDATE events
         SET registered_count = registered_count + 1
       WHERE id = $1
         AND status = $2
         AND (capacity IS NULL OR capacity = 0 OR registered_count < capacity)
       RETURNING id`,
      [event.id, EventStatus.PUBLISHED],
    );
    // node-postgres returns [rows, affectedCount] for UPDATE ... RETURNING.
    const rows =
      Array.isArray(result) && Array.isArray(result[0])
        ? (result[0] as unknown[])
        : (result as unknown[]);
    if (!rows || rows.length === 0) {
      throw new ConflictException('This event is full.');
    }
  }

  private async confirmFree(
    manager: EntityManager,
    event: Event,
    registration: Registration,
  ): Promise<Registration> {
    await this.holdSeat(manager, event);
    registration.qr_salt = this.generateQrSalt();
    registration.qr_code_hash = this.generateQrHash(
      registration.user_id,
      registration.user_id,
      event.id,
      registration.qr_salt,
    );
    registration.status = RegistrationStatus.CONFIRMED;
    registration.payment_method = 'FREE';
    return manager.getRepository(Registration).save(registration);
  }

  /**
   * How this club takes money: straight to its UPI ID when the funds module
   * is on and one is set, otherwise Razorpay if this server has keys.
   */
  private async paymentMethodFor(
    manager: EntityManager,
    event: Event,
  ): Promise<{ method: 'UPI' | 'RAZORPAY'; club: Club | null } | null> {
    const club = await manager.getRepository(Club).findOne({
      where: { id: event.club_id },
      select: { id: true, name: true, settings: true },
    });
    if (
      club &&
      isModuleEnabled(club.settings, ClubModule.FUNDS) &&
      club.settings?.upi_id
    ) {
      return { method: 'UPI', club };
    }
    if (this.configService.get<string>('RAZORPAY_KEY_ID')) {
      return { method: 'RAZORPAY', club };
    }
    return null;
  }

  /**
   * Starts payment for a paid registration. UPI payments hold the seat
   * while the payer pays and the treasurer checks; the price is locked so
   * later price changes don't affect what was asked for.
   */
  private async beginPayment(
    manager: EntityManager,
    event: Event,
    registration: Registration,
  ): Promise<Registration> {
    const how = await this.paymentMethodFor(manager, event);
    if (!how) {
      throw new BadRequestException(
        'This club hasn’t set up a way to collect payments yet. Ask the organisers.',
      );
    }
    registration.price_at_registration = Number(event.price);
    if (how.method === 'UPI') {
      await this.holdSeat(manager, event);
      registration.status = RegistrationStatus.PENDING_PAYMENT;
      registration.payment_method = 'UPI';
      registration.payment_ref = makePaymentRef();
    } else {
      registration.status = RegistrationStatus.PENDING;
      registration.payment_method = 'RAZORPAY';
    }
    return manager.getRepository(Registration).save(registration);
  }

  /** Issues the ticket's QR. The caller saves the registration. */
  stampTicket(registration: Registration): void {
    registration.qr_salt = this.generateQrSalt();
    registration.qr_code_hash = this.generateQrHash(
      registration.id,
      registration.user_id,
      registration.event_id,
      registration.qr_salt,
    );
    registration.status = RegistrationStatus.CONFIRMED;
  }

  /** After a ticket is confirmed outside this service (a checked payment). */
  deliverTicket(registration: Registration, event: Event): void {
    this.afterConfirmed(registration, event);
  }

  /** What the payer needs to pay over UPI, and where their payment stands. */
  async getPayment(id: string, userId: string) {
    const registration = await this.findOne(id, userId);
    if (registration.payment_method !== 'UPI') {
      return {
        method: registration.payment_method,
        status: registration.status,
      };
    }
    const club = await this.dataSource.getRepository(Club).findOne({
      where: { id: registration.event.club_id },
      select: { id: true, name: true, settings: true },
    });
    const amount = Number(
      registration.price_at_registration ?? registration.event.price,
    );
    const upiId = club?.settings?.upi_id ?? null;
    const link =
      upiId && registration.payment_ref
        ? upiLink({
            upiId,
            payee: club!.name,
            amount,
            ref: registration.payment_ref,
            note: registration.event.title,
          })
        : null;
    const waiting = registration.status === RegistrationStatus.PENDING_PAYMENT;
    const since = registration.reviewed_at ?? registration.registered_at;
    return {
      method: 'UPI',
      status: registration.status,
      amount,
      payee: club?.name ?? '',
      upi_id: upiId,
      ref: registration.payment_ref,
      upi_link: waiting ? link : null,
      qr:
        waiting && link
          ? await QRCode.toDataURL(link, { width: 280, margin: 1 })
          : null,
      utr: registration.payment_utr,
      utr_submitted_at: registration.utr_submitted_at,
      note: registration.payment_note,
      hold_until:
        waiting && !registration.payment_utr
          ? new Date(new Date(since).getTime() + UPI_HOLD_HOURS * 3600e3)
          : null,
    };
  }

  /** The payer reports the UPI transaction reference for the treasurer to check. */
  async submitUtr(id: string, userId: string, raw: string) {
    const registration = await this.findOne(id, userId);
    if (
      registration.payment_method !== 'UPI' ||
      registration.status !== RegistrationStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        'This ticket is not waiting for a UPI payment.',
      );
    }
    const utr = normaliseUtr(raw);
    if (!utr) {
      throw new BadRequestException(
        'That doesn’t look like a UPI reference. It is usually 12 digits, shown as UTR or UPI Ref No.',
      );
    }
    const taken = await this.registrationRepo.findOne({
      where: { payment_utr: utr },
      select: { id: true },
    });
    if (taken && taken.id !== registration.id) {
      throw new ConflictException(
        'That transaction has already been used for a ticket.',
      );
    }
    await this.registrationRepo.update(
      { id: registration.id },
      { payment_utr: utr, utr_submitted_at: new Date(), payment_note: null },
    );
    void this.notifyTreasurers(
      registration.event,
      registration.user_id,
      (who) => ({
        kind: 'payment_to_check',
        title: `Payment to check: ${registration.event.title}`,
        body: `${who} says they have paid. Match the UTR with your bank statement.`,
      }),
    );
    return this.getPayment(id, userId);
  }

  /** Tells the club's leads and treasurers something about someone's money. */
  private async notifyTreasurers(
    event: Event,
    payerId: string,
    message: (payerName: string) => {
      kind: string;
      title: string;
      body: string;
    },
  ) {
    try {
      const rows = await this.dataSource.getRepository(ClubMembership).find({
        where: [
          { club_id: event.club_id, role: MembershipRole.LEAD },
          { club_id: event.club_id, can_manage_funds: true },
        ],
        select: { user_id: true },
      });
      const payer = await this.usersService.findOne(payerId);
      await this.inbox.notify([...new Set(rows.map((r) => r.user_id))], {
        ...message(payer?.name ?? 'Someone'),
        link: `/manage/clubs/${event.club_id}/funds`,
      });
    } catch (err) {
      this.logger.error('Failed to tell treasurers about a payment', err);
    }
  }

  /** Caches the QR, emails the ticket and schedules reminders. */
  private afterConfirmed(registration: Registration, event: Event): void {
    const ttl = qrCacheTtl(event.end_time);
    if (ttl > 0) {
      void this.redisService.set(
        qrCacheKey(registration.qr_code_hash),
        registration.id,
        ttl,
      );
    }

    void this.generateQrDataUrl(registration.qr_code_hash).then((qrDataUrl) =>
      this.usersService.findOne(registration.user_id).then((user) => {
        if (!user) return;
        return this.emailService
          .sendRegistrationConfirmed(user.email, {
            name: user.name,
            eventTitle: event.title,
            eventDate: event.start_time.toISOString(),
            eventVenue: event.is_online ? 'Online' : (event.venue ?? ''),
            qrCodeUrl: qrDataUrl,
          })
          .catch((err: unknown) =>
            this.logger.error(
              `Failed to send registration confirmation to ${user.email}`,
              err,
            ),
          );
      }),
    );

    registration.event = event;
    void this.remindersService.scheduleForRegistration(registration);
  }

  // ---------------------------------------------------------------------------
  // Organiser review
  // ---------------------------------------------------------------------------

  /**
   * Leads and core members approve or reject registrations for events that
   * need approval. Approval takes a seat, so it fails when the event is full.
   */
  async review(
    eventId: string,
    registrationId: string,
    approve: boolean,
    reviewerId: string,
  ): Promise<Registration> {
    const confirmed: { registration?: Registration; event?: Event } = {};
    const result = await this.dataSource.transaction(async (manager) => {
      const event = await manager.getRepository(Event).findOne({
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) throw new NotFoundException('Event not found');
      await this.assertOrganiser(manager, event, reviewerId);

      const repo = manager.getRepository(Registration);
      const registration = await repo.findOne({
        where: { id: registrationId, event_id: eventId },
      });
      if (!registration) throw new NotFoundException('Registration not found');
      if (registration.status !== RegistrationStatus.AWAITING_APPROVAL) {
        throw new BadRequestException('This registration was already decided.');
      }

      registration.reviewed_at = new Date();
      if (!approve) {
        registration.status = RegistrationStatus.REJECTED;
        return repo.save(registration);
      }
      if (Number(event.price) === 0) {
        const saved = await this.confirmFree(manager, event, registration);
        confirmed.registration = saved;
        confirmed.event = event;
        return saved;
      }
      // Paid: approved, now waiting for payment.
      return this.beginPayment(manager, event, registration);
    });
    if (confirmed.registration && confirmed.event) {
      this.afterConfirmed(confirmed.registration, confirmed.event);
    }
    this.notifyDecision(eventId, result).catch((err: unknown) =>
      this.logger.error('Failed to notify about a registration decision', err),
    );
    return result;
  }

  private async notifyDecision(
    eventId: string,
    registration: Registration,
  ): Promise<void> {
    const event = await this.dataSource
      .getRepository(Event)
      .findOne({ where: { id: eventId } });
    if (!event) return;
    const approved = registration.status !== RegistrationStatus.REJECTED;
    await this.inbox.notify(registration.user_id, {
      kind: approved ? 'registration_approved' : 'registration_rejected',
      title: approved
        ? `You're in: ${event.title}`
        : `Not this time: ${event.title}`,
      body: approved
        ? registration.status === RegistrationStatus.PENDING ||
          registration.status === RegistrationStatus.PENDING_PAYMENT
          ? 'Your registration was approved. Pay to confirm your seat.'
          : 'Your registration was approved. Your ticket is ready.'
        : 'The organisers could not offer you a place.',
      link: approved ? `/tickets/${registration.id}` : `/events/${eventId}`,
    });
  }

  /** Everyone registered for an event, with answers, for its organisers. */
  async listForOrganiser(eventId: string, organiserId: string) {
    const event = await this.dataSource
      .getRepository(Event)
      .findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    await this.assertOrganiser(this.dataSource.manager, event, organiserId);

    const registrations = await this.registrationRepo.find({
      where: { event_id: eventId },
      relations: ['user'],
      order: { registered_at: 'ASC' },
    });
    return {
      form: event.registration_form ?? [],
      registrations: registrations.map((r) => ({
        id: r.id,
        status: r.status,
        registered_at: r.registered_at,
        checked_in_at: r.checked_in_at,
        reviewed_at: r.reviewed_at,
        team_id: r.team_id,
        answers: r.answers ?? {},
        user: r.user
          ? {
              id: r.user.id,
              name: r.user.name,
              email: r.user.email,
              roll_number: r.user.roll_number,
              department: r.user.department,
            }
          : null,
      })),
    };
  }

  private async assertOrganiser(
    manager: EntityManager,
    event: { id: string; club_id: string },
    userId: string,
  ): Promise<void> {
    if (!(await isEventOrganiser(manager, event, userId))) {
      throw new ForbiddenException(
        'Only the organising clubs’ leads and core team can do this',
      );
    }
  }

  async confirmByOrderId(orderId: string): Promise<Registration | null> {
    // Use QueryRunner with pessimistic lock for idempotency and atomicity
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const registrationRepo = queryRunner.manager.getRepository(Registration);
      const eventRepo = queryRunner.manager.getRepository(Event);

      // Lock the row against concurrent confirmation. Postgres can't lock
      // through the outer joins relations add, so load those after.
      const locked = await registrationRepo.findOne({
        where: { razorpay_order_id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      const registration = locked
        ? await registrationRepo.findOne({
            where: { id: locked.id },
            relations: ['user', 'event'],
          })
        : null;
      if (!registration) {
        await queryRunner.commitTransaction();
        return null;
      }

      // prevent re-confirmation of already confirmed registrations
      // Only process status change if currently in PENDING state
      if (registration.status === RegistrationStatus.CONFIRMED) {
        this.logger.debug(
          `Registration ${registration.id} already confirmed for order ${orderId}`,
        );
        await queryRunner.commitTransaction();
        return registration;
      }
      if (registration.status === RegistrationStatus.CANCELLED) {
        this.logger.warn(
          `Cannot confirm cancelled registration ${registration.id} for order ${orderId}`,
        );
        await queryRunner.commitTransaction();
        return null;
      }

      // prevent confirmation if event has been cancelled
      // Check event status from the loaded relation (already fetched with relations: ['user', 'event'])
      if (registration.event?.status === 'cancelled') {
        this.logger.warn(
          `Cannot confirm registration ${registration.id} — event ${registration.event_id} has been cancelled`,
        );
        await queryRunner.commitTransaction();
        return null;
      }

      // Verify capacity before incrementing (re-check under lock)
      const event = await eventRepo.findOne({
        where: { id: registration.event_id },
        lock: { mode: 'pessimistic_write' },
      });
      if (event && event.capacity && event.registered_count >= event.capacity) {
        this.logger.warn(
          `Cannot confirm registration ${registration.id} — event at capacity`,
        );
        await queryRunner.commitTransaction();
        throw new ConflictException(
          'Event capacity exceeded. Registration cannot be confirmed.',
        );
      }

      registration.status = RegistrationStatus.CONFIRMED;
      registration.qr_salt = this.generateQrSalt();
      registration.qr_code_hash = this.generateQrHash(
        registration.id,
        registration.user_id,
        registration.event_id,
        registration.qr_salt,
      );
      const saved = await registrationRepo.save(registration);

      // increment registered_count when confirming paid registration
      // Now done atomically within lock transaction
      await eventRepo.increment(
        { id: registration.event_id },
        'registered_count',
        1,
      );

      await queryRunner.commitTransaction();

      const ttl = qrCacheTtl(registration.event.end_time);
      if (ttl > 0) {
        void this.redisService.set(
          qrCacheKey(saved.qr_code_hash),
          saved.id,
          ttl,
        );
      }

      // generate QR data URL for email instead of raw hash
      void this.generateQrDataUrl(saved.qr_code_hash).then((qrDataUrl) => {
        // Add error handling to email send to surface failures
        void this.emailService
          .sendRegistrationConfirmed(registration.user.email, {
            name: registration.user.name,
            eventTitle: registration.event.title,
            eventDate: registration.event.start_time.toISOString(),
            eventVenue: registration.event.venue ?? '',
            qrCodeUrl: qrDataUrl,
          })
          .catch((err) => {
            this.logger.error(
              `Failed to send registration confirmation email to ${registration.user.email}`,
              err,
            );
          });
      });

      // Schedule reminders for the now-confirmed paid registration.
      // event relation is already loaded above.
      void this.remindersService.scheduleForRegistration(saved);

      return saved;
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async remove(id: string, userId: string): Promise<{ message: string }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let cancelledQrHash: string | null = null;

    try {
      const registrationRepo = queryRunner.manager.getRepository(Registration);
      const waitlistRepo = queryRunner.manager.getRepository(Waitlist);

      const registration = await registrationRepo.findOne({
        where: { id },
        relations: ['event', 'user'],
      });
      if (!registration) throw new NotFoundException('Ticket not found');
      if (registration.user_id !== userId) {
        throw new ForbiddenException("You cannot cancel someone else's ticket");
      }

      cancelledQrHash = registration.qr_code_hash ?? null;

      const eventId = registration.event_id;
      const eventTitle = registration.event.title;
      const heldForUpi =
        registration.status === RegistrationStatus.PENDING_PAYMENT &&
        registration.payment_method === 'UPI';
      if (heldForUpi && registration.payment_utr) {
        throw new BadRequestException(
          'Your payment is being checked. Ask the organisers if you need to cancel and get a refund.',
        );
      }
      const wasConfirmed =
        registration.status === RegistrationStatus.CONFIRMED || heldForUpi;
      // A paid ticket's money goes back through the club's treasurers.
      const refundDue =
        registration.status === RegistrationStatus.CONFIRMED &&
        ((registration.payment_method === 'UPI' &&
          !!registration.payment_confirmed_at) ||
          registration.payment_method === 'RAZORPAY');
      const paidPaise = Math.round(
        Number(registration.price_at_registration ?? 0) * 100,
      );

      // ── Cancel pending reminder jobs BEFORE modifying the registration ────
      await this.remindersService.cancelForRegistration(id);

      // ── soft cancel instead of hard delete ────────────────────
      // Preserves financial history, NAAC report data, and audit trail.
      registration.status = RegistrationStatus.CANCELLED;
      registration.qr_code_hash = null as any;
      await registrationRepo.save(registration);

      // decrement registered_count when cancelling a confirmed registration
      if (wasConfirmed) {
        // Use raw query to safely decrement without going below 0
        await queryRunner.manager.query(
          `
          UPDATE events
          SET registered_count = GREATEST(0, registered_count - 1)
          WHERE id = $1
        `,
          [eventId],
        );
      }

      // ── Waitlist promotion ────────────────────────────────────────────────
      const nextInLine = await waitlistRepo.findOne({
        where: { event_id: eventId },
        order: { position: 'ASC' },
        relations: ['user'],
      });
      if (nextInLine) {
        const promotedEvent = await queryRunner.manager
          .getRepository(Event)
          .findOne({ where: { id: eventId } });

        // Save first to get the id; reuse their row if they had cancelled.
        const previous = await registrationRepo.findOne({
          where: { event_id: eventId, user_id: nextInLine.user_id },
        });
        const newRegistration = await freshRow(
          queryRunner.manager,
          previous,
          eventId,
          nextInLine.user_id,
        );
        newRegistration.status = RegistrationStatus.PENDING;
        const savedPromotion = await registrationRepo.save(newRegistration);

        if (promotedEvent && Number(promotedEvent.price) === 0) {
          // use the actual saved registration ID, not crypto.randomUUID()
          savedPromotion.status = RegistrationStatus.CONFIRMED;
          savedPromotion.qr_salt = this.generateQrSalt();
          savedPromotion.qr_code_hash = this.generateQrHash(
            savedPromotion.id,
            nextInLine.user_id,
            eventId,
            savedPromotion.qr_salt,
          );
          await registrationRepo.save(savedPromotion);

          // increment registered_count when promoting free event from waitlist
          const eventRepoForPromotion =
            queryRunner.manager.getRepository(Event);
          await eventRepoForPromotion.increment(
            { id: eventId },
            'registered_count',
            1,
          );
        } else if (promotedEvent) {
          // Paid: start payment the way this club collects it. If it can't
          // (no method set up), the row stays waiting for payment as before.
          try {
            await this.beginPayment(
              queryRunner.manager,
              promotedEvent,
              savedPromotion,
            );
          } catch (err) {
            this.logger.warn(
              `Promoted ${savedPromotion.id} without a payment method: ${String(err)}`,
            );
          }
        }

        await waitlistRepo.remove(nextInLine);
        // Everyone behind moves up one place.
        await waitlistRepo
          .createQueryBuilder()
          .update(Waitlist)
          .set({ position: () => 'position - 1' })
          .where('event_id = :eventId AND position > :pos', {
            eventId,
            pos: nextInLine.position,
          })
          .execute();
        this.notifyWaitlistPromotion(nextInLine.user_id, eventTitle, eventId);
      }

      await queryRunner.commitTransaction();

      if (refundDue) {
        void this.notifyTreasurers(registration.event, userId, (who) => ({
          kind: 'refund_due',
          title: `Refund due: ${registration.event.title}`,
          body:
            registration.payment_method === 'UPI'
              ? `${who} cancelled a ticket they paid ₹${(paidPaise / 100).toFixed(2)} for over UPI (${registration.payment_ref}). Send it back and record the refund in the ledger.`
              : `${who} cancelled a ticket they paid ₹${(paidPaise / 100).toFixed(2)} for through Razorpay. Refund it from the Razorpay dashboard if your policy allows.`,
        }));
      }

      // S.2 FIX — invalidate QR cache after commit
      if (cancelledQrHash) {
        void this.redisService.del(qrCacheKey(cancelledQrHash));
      }

      return { message: 'Ticket cancelled successfully. Waitlist processed.' };
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async linkOrderId(registrationId: string, orderId: string): Promise<void> {
    await this.registrationRepo.update(registrationId, {
      razorpay_order_id: orderId,
    });
  }

  /** The caller's tickets, newest first, skipping events that were deleted. */
  async findMyTickets(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Registration>> {
    const result = await paginateRepository(
      this.registrationRepo,
      {
        where: { user_id: userId, event: { id: Not(IsNull()) } },
        relations: ['event', 'event.club'],
        order: { registered_at: 'DESC' },
      },
      page,
      limit,
    );
    result.data.forEach((r) => this.hideTicketSecrets(r));
    return result;
  }

  async findOne(id: string, userId: string): Promise<Registration> {
    const registration = await this.registrationRepo.findOne({
      where: { id },
      relations: ['event', 'event.club'],
    });
    if (!registration || !registration.event) {
      throw new NotFoundException('Registration not found');
    }
    if (registration.user_id !== userId) {
      throw new ForbiddenException('You cannot view this ticket');
    }
    return registration;
  }

  /** One of the caller's tickets, as shown on the ticket page. */
  async findTicket(id: string, userId: string): Promise<Registration> {
    const registration = await this.findOne(id, userId);
    this.hideTicketSecrets(registration);
    return registration;
  }

  /**
   * Tickets go to their owner, but the meeting link follows the event's own
   * rule (shown near the start, on the event page) and the QR salt stays put.
   */
  private hideTicketSecrets(r: Registration) {
    if (r.event) (r.event as Partial<Event>).meeting_link = undefined;
    (r as Partial<Registration>).qr_salt = undefined;
  }

  async getQrCode(
    id: string,
    userId: string,
  ): Promise<{ qr_code_hash: string }> {
    const reg = await this.findOne(id, userId);
    if (reg.status !== RegistrationStatus.CONFIRMED) {
      throw new BadRequestException(
        'Ticket is not confirmed yet — payment may be pending',
      );
    }
    if (!reg.qr_code_hash) {
      throw new BadRequestException('QR code not yet generated');
    }
    return { qr_code_hash: reg.qr_code_hash };
  }

  private notifyWaitlistPromotion(
    userId: string,
    eventTitle: string,
    eventId: string,
  ): void {
    void this.inbox.notify(userId, {
      kind: 'waitlist_promoted',
      title: `A seat opened up for ${eventTitle}`,
      body: 'You were next on the waitlist. Open the event to see your ticket.',
      link: `/events/${eventId}`,
    });
  }

  /**
   * Daily sanity check to validate registered_count denormalized column.
   * Counts actual CONFIRMED registrations and compares with registered_count.
   * Logs alert if drift detected (indicates a bug in the atomic counter logic).
   */
  async sanityCheckRegisteredCounts(): Promise<{
    drift_found: boolean;
    drift_details: Array<{
      event_id: string;
      expected: number;
      actual: number;
    }>;
  }> {
    const drift_details: Array<{
      event_id: string;
      expected: number;
      actual: number;
    }> = [];

    // Get all events (capacity check will be done in memory)
    const events = await this.registrationRepo.manager
      .getRepository(Event)
      .find();

    for (const event of events) {
      // Skip events without capacity limit
      if (event.capacity === null || event.capacity === undefined) {
        continue;
      }

      // Count actual CONFIRMED registrations
      // Seats are held by tickets (used or not) and UPI payments in progress.
      const actualCount = await this.registrationRepo.count({
        where: [
          {
            event_id: event.id,
            status: In([
              RegistrationStatus.CONFIRMED,
              RegistrationStatus.ATTENDED,
              RegistrationStatus.NO_SHOW,
            ]),
          },
          {
            event_id: event.id,
            status: RegistrationStatus.PENDING_PAYMENT,
            payment_method: 'UPI',
          },
        ],
      });

      if (actualCount !== event.registered_count) {
        this.logger.warn(
          {
            event_id: event.id,
            expected: event.registered_count,
            actual: actualCount,
            drift: actualCount - event.registered_count,
          },
          'Registered count mismatch detected — capacity counter drift!',
        );
        drift_details.push({
          event_id: event.id,
          expected: event.registered_count,
          actual: actualCount,
        });
      }
    }

    return {
      drift_found: drift_details.length > 0,
      drift_details,
    };
  }

  /**
   * Transitions CONFIRMED registrations to NO_SHOW once their event has been
   * over for more than an hour and the attendee never got checked in.
   * Intended to run hourly via SchedulerService.
   */
  async markNoShows(): Promise<{ updated: number }> {
    const result = await this.registrationRepo
      .createQueryBuilder()
      .update(Registration)
      .set({ status: RegistrationStatus.NO_SHOW })
      .where('status = :confirmed', {
        confirmed: RegistrationStatus.CONFIRMED,
      })
      .andWhere('checked_in_at IS NULL')
      .andWhere(
        `event_id IN (SELECT id FROM events WHERE end_time < NOW() - INTERVAL '1 hour')`,
      )
      .execute();

    const updated = result.affected ?? 0;
    if (updated > 0) {
      this.logger.log(`Marked ${updated} registration(s) as NO_SHOW`);
    }
    return { updated };
  }

  /**
   * Cancels registrations that have sat in PENDING/PENDING_PAYMENT for more
   * than 30 minutes without the user completing payment. These never
   * incremented registered_count (that only happens on confirmation), so
   * there's no capacity counter to release — just a stale row to close out.
   * Intended to run every 10 minutes via SchedulerService.
   */
  async expireStalePendingRegistrations(): Promise<{ cancelled: number }> {
    const result = await this.registrationRepo
      .createQueryBuilder()
      .update(Registration)
      .set({ status: RegistrationStatus.CANCELLED })
      .where('status IN (:...statuses)', {
        statuses: [
          RegistrationStatus.PENDING,
          RegistrationStatus.PENDING_PAYMENT,
        ],
      })
      .andWhere(`registered_at < NOW() - INTERVAL '30 minutes'`)
      .andWhere(`payment_method <> 'UPI'`)
      .execute();

    // UPI payers who never reported a transaction give the held seat back.
    const upi: unknown = await this.registrationRepo.manager.query(
      `WITH expired AS (
         UPDATE registrations
            SET status = $1
          WHERE status = $2
            AND payment_method = 'UPI'
            AND payment_utr IS NULL
            AND COALESCE(reviewed_at, registered_at) < NOW() - make_interval(hours => $3)
          RETURNING event_id
       ), released AS (
         UPDATE events e
            SET registered_count = GREATEST(0, e.registered_count - x.n)
           FROM (SELECT event_id, COUNT(*)::int AS n FROM expired GROUP BY event_id) x
          WHERE e.id = x.event_id
          RETURNING x.n
       )
       SELECT COALESCE(SUM(n), 0)::int AS n FROM released`,
      [
        RegistrationStatus.CANCELLED,
        RegistrationStatus.PENDING_PAYMENT,
        UPI_HOLD_HOURS,
      ],
    );
    const released = Array.isArray(upi)
      ? Number((upi[0] as { n?: number })?.n ?? 0)
      : 0;

    const cancelled = (result.affected ?? 0) + released;
    if (cancelled > 0) {
      this.logger.log(`Expired ${cancelled} stale pending registration(s)`);
    }
    return { cancelled };
  }
}
