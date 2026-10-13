import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import { Registration } from './entities/registration.entity';
import { Waitlist } from './entities/waitlist.entity';
import { CreateRegistrationDto } from './dto/create-registration.dto';
import { Event, EventStatus } from '../events/entities/event.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { FirebaseService } from '../firebase/firebase.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import { RedisService } from '../redis/redis.service';
import { RemindersService } from '../reminders/reminders.service';
import {
  paginateQueryBuilder,
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';

const qrCacheKey = (hash: string): string => `qr:${hash}`;
const qrCacheTtl = (eventEndTime: Date): number =>
  Math.max(0, Math.floor((eventEndTime.getTime() - Date.now()) / 1000));

type CreateResult = Registration | { message: string; position: number };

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
    private readonly firebaseService: FirebaseService,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
    private readonly redisService: RedisService,
    private readonly remindersService: RemindersService,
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

    let confirmedFreeRegistration: Registration | null = null;
    let confirmedEvent: Event | null = null;
    let createdRegistration: Registration | null = null;

    try {
      const eventRepo = queryRunner.manager.getRepository(Event);
      const registrationRepo = queryRunner.manager.getRepository(Registration);
      const waitlistRepo = queryRunner.manager.getRepository(Waitlist);

      const event = await eventRepo.findOne({
        where: { id: eventId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!event) throw new NotFoundException('Event not found');

      // ── reject registration for cancelled or past events ────────
      if (event.status === 'cancelled') {
        throw new BadRequestException('This event has been cancelled.');
      }
      if (event.end_time && new Date(event.end_time) < new Date()) {
        throw new BadRequestException('This event has already ended.');
      }

      // use registered_count denormalized column for fast capacity check
      if (event.capacity > 0 && event.registered_count >= event.capacity) {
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

        const waitlistEntry = waitlistRepo.create({
          event_id: eventId,
          user_id: userId,
          position,
        });
        await waitlistRepo.save(waitlistEntry);
        await queryRunner.commitTransaction();

        return {
          message: 'Event sold out. You have been added to the waitlist.',
          position,
        };
      }

      const existing = await registrationRepo.findOne({
        where: { event_id: eventId, user_id: userId },
      });
      if (existing)
        throw new ConflictException(
          'You are already registered for this event',
        );

      // for free events, use atomic CTE INSERT to increment counter and create registration
      if (Number(event.price) === 0) {
        const qrSalt = this.generateQrSalt();
        const qrHash = this.generateQrHash(userId, userId, eventId, qrSalt);

        // Atomic CTE: if event capacity allows and is published, increment registered_count and insert registration
        const result = await queryRunner.query(
          `
          WITH bumped AS (
            UPDATE events
            SET registered_count = registered_count + 1
            WHERE id = $1
              AND (capacity IS NULL OR registered_count < capacity)
              AND status = $2
            RETURNING id
          )
          INSERT INTO registrations (id, user_id, event_id, status, qr_salt, qr_code_hash, team_id, created_at)
          SELECT gen_random_uuid(), $3, bumped.id, $4, $5, $6, $7, NOW()
          FROM bumped
          RETURNING id, user_id, event_id, status, qr_salt, qr_code_hash, created_at
        `,
          [
            eventId,
            EventStatus.PUBLISHED,
            userId,
            RegistrationStatus.CONFIRMED,
            qrSalt,
            qrHash,
            teamId || null,
          ],
        );

        if (!result || result.length === 0) {
          // Capacity exceeded after counter increment, or event not published
          throw new ConflictException(
            'Event capacity exceeded or is not published. Please try again.',
          );
        }

        const regRow = result[0];
        confirmedFreeRegistration = registrationRepo.create({
          id: regRow.id,
          user_id: regRow.user_id,
          event_id: regRow.event_id,
          status: regRow.status,
          qr_salt: regRow.qr_salt,
          qr_code_hash: regRow.qr_code_hash,
          team_id: teamId || undefined,
        }) as any;
        // Set timestamps from query result
        (confirmedFreeRegistration as any).created_at = regRow.created_at;
        confirmedEvent = event;
        createdRegistration = confirmedFreeRegistration;
      } else {
        // Paid events go through Razorpay (see payments/upi.service.ts and
        // PaymentsService.initiatePayment) — price is locked at registration
        // time so refund/transaction amounts stay consistent even if the
        // event's price changes later.
        const paidRegistration = registrationRepo.create({
          event_id: eventId,
          user_id: userId,
          team_id: teamId ?? undefined,
          status: RegistrationStatus.PENDING,
          payment_method: 'RAZORPAY',
          price_at_registration: Number(event.price),
        });
        await registrationRepo.save(paidRegistration);
        createdRegistration = paidRegistration;
        confirmedFreeRegistration = null;
      }

      await queryRunner.commitTransaction();

      // ── Post-commit: cache QR, send confirmation email, schedule reminders ──
      if (confirmedFreeRegistration && confirmedEvent) {
        const ttl = qrCacheTtl(confirmedEvent.end_time);
        if (ttl > 0) {
          this.redisService.set(
            qrCacheKey(confirmedFreeRegistration.qr_code_hash),
            confirmedFreeRegistration.id,
            ttl,
          );
        }

        // generate QR data URL for email instead of raw hash
        const qrHash = confirmedFreeRegistration.qr_code_hash;
        void this.generateQrDataUrl(qrHash).then((qrDataUrl) => {
          void this.usersService.findOne(userId).then((user) => {
            if (user && confirmedFreeRegistration && confirmedEvent) {
              // Add error handling to email send to surface failures
              void this.emailService
                .sendRegistrationConfirmed(user.email, {
                  name: user.name,
                  eventTitle: confirmedEvent.title,
                  eventDate: confirmedEvent.start_time.toISOString(),
                  eventVenue: confirmedEvent.venue ?? '',
                  qrCodeUrl: qrDataUrl,
                })
                .catch((err) => {
                  this.logger.error(
                    `Failed to send registration confirmation email to ${user.email}`,
                    err,
                  );
                });
            }
          });
        });

        // Schedule event reminders — attach event relation so RemindersService
        // can read start_time without an extra DB query.
        confirmedFreeRegistration.event = confirmedEvent;
        void this.remindersService.scheduleForRegistration(
          confirmedFreeRegistration,
        );
      }

      return createdRegistration!;
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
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

      // Use pessimistic_write lock to prevent concurrent confirmation
      const registration = await registrationRepo.findOne({
        where: { razorpay_order_id: orderId },
        relations: ['user', 'event'],
        lock: { mode: 'pessimistic_write' },
      });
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
        this.redisService.set(qrCacheKey(saved.qr_code_hash), saved.id, ttl);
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
      const wasConfirmed = registration.status === RegistrationStatus.CONFIRMED;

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

        // Create the registration first to get a DB-generated UUID
        const newRegistration = registrationRepo.create({
          event_id: eventId,
          user_id: nextInLine.user_id,
          status: RegistrationStatus.PENDING,
        });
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
        }

        await waitlistRepo.remove(nextInLine);
        this.notifyWaitlistPromotion(nextInLine.user_id, eventTitle, eventId);
      }

      await queryRunner.commitTransaction();

      // S.2 FIX — invalidate QR cache after commit
      if (cancelledQrHash) {
        this.redisService.del(qrCacheKey(cancelledQrHash));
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

  findAll(): Promise<Registration[]> {
    return this.registrationRepo.find({ relations: ['event', 'user'] });
  }

  // paginated
  findMyTickets(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Registration>> {
    return paginateRepository(
      this.registrationRepo,
      {
        where: { user_id: userId },
        relations: ['event'],
        order: { registered_at: 'DESC' },
      },
      page,
      limit,
    );
  }

  async findOne(id: string, userId: string): Promise<Registration> {
    const registration = await this.registrationRepo.findOne({
      where: { id },
      relations: ['event', 'user'],
    });
    if (!registration) throw new NotFoundException('Registration not found');
    if (registration.user_id !== userId) {
      throw new ForbiddenException('You cannot view this ticket');
    }
    return registration;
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
    void this.usersService.getFcmToken(userId).then((token) => {
      if (token) {
        void this.firebaseService.sendToDevice(
          token,
          `You're in! 🎉`,
          `A spot opened up for ${eventTitle}. Complete your registration now.`,
          { eventId, type: 'waitlist_promotion' },
        );
      }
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
      const actualCount = await this.registrationRepo.count({
        where: { event_id: event.id, status: RegistrationStatus.CONFIRMED },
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
      .execute();

    const cancelled = result.affected ?? 0;
    if (cancelled > 0) {
      this.logger.log(`Expired ${cancelled} stale pending registration(s)`);
    }
    return { cancelled };
  }
}
