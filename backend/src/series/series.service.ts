import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as crypto from 'crypto';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

import { EventSeries, RecurrenceType } from './entities/event-series.entity';
import {
  SeriesRegistration,
  SeriesRegistrationStatus,
} from './entities/series-registration.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UserRole } from '../users/entities/user.entity';
import { RemindersService } from '../reminders/reminders.service';
import { RedisService } from '../redis/redis.service';
import { CreateSeriesDto } from './dto/create-series.dto';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

const MAX_SESSIONS = 52; // cap for WEEKLY/BIWEEKLY/CUSTOM
const QR_CACHE_KEY = (hash: string) => `qr:${hash}`;

@Injectable()
export class SeriesService {
  constructor(
    @InjectRepository(EventSeries)
    private readonly seriesRepo: Repository<EventSeries>,

    @InjectRepository(SeriesRegistration)
    private readonly seriesRegRepo: Repository<SeriesRegistration>,

    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    @InjectDataSource()
    private readonly dataSource: DataSource,

    private readonly configService: ConfigService,
    private readonly remindersService: RemindersService,
    private readonly redisService: RedisService,

    // inject certificates queue so triggerCertificates() can
    // actually queue the BullMQ job instead of leaving a TODO stub.
    // IMPORTANT: SeriesModule must also register this queue:
    //   BullModule.registerQueue({ name: 'certificates' })
    @InjectQueue('certificates')
    private readonly certificatesQueue: Queue,

    @InjectPinoLogger(SeriesService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Create ────────────────────────────────────────────────────────────────

  /**
   * POST /series
   * Creates an event series and auto-generates all child Event rows.
   * Caller must be a Club Lead (or Admin).
   */
  async createSeries(
    dto: CreateSeriesDto,
    userId: string,
    userRole?: UserRole,
  ): Promise<EventSeries> {
    // 1. Assert lead membership (admins bypass the membership check)
    let membership: ClubMembership | null = null;
    const isAdmin =
      userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN;

    if (isAdmin) {
      // Admins can create a series for any club — load membership for college_id only
      membership = await this.membershipRepo.findOne({
        where: { club: { id: dto.clubId } },
        relations: ['club', 'club.college'],
      });
      if (!membership) {
        // No members yet — load club directly for college_id
        throw new BadRequestException('Club not found or has no members');
      }
    } else {
      membership = await this.membershipRepo.findOne({
        where: {
          user: { id: userId },
          club: { id: dto.clubId },
          role: MembershipRole.LEAD,
        },
        relations: ['club', 'club.college'],
      });
      if (!membership) {
        throw new ForbiddenException('You are not a lead of this club');
      }
    }

    // 2. Generate session date pairs from recurrence config
    const sessions = this.generateSessionDates(dto);
    if (sessions.length < 2) {
      throw new BadRequestException('A series must have at least 2 sessions');
    }
    if (sessions[0].start <= new Date()) {
      throw new BadRequestException('The first session must be in the future');
    }

    // 3. Build the recurrence config to persist in JSONB
    const recurrenceToStore =
      dto.recurrence.type === RecurrenceType.CUSTOM
        ? {
            type: dto.recurrence.type,
            session_dates: dto.recurrence.session_dates,
            session_duration_minutes: dto.sessionDurationMinutes,
          }
        : {
            type: dto.recurrence.type,
            first_session_start: dto.firstSessionStart,
            session_duration_minutes: dto.sessionDurationMinutes,
            end_date: dto.recurrence.end_date,
          };

    // 4. Create series + all child events in a single transaction
    const saved = await this.dataSource.transaction(async (manager) => {
      const seriesEntity = manager.create(EventSeries, {
        club_id: dto.clubId,
        title: dto.title,
        description: dto.description ?? null,
        recurrence: recurrenceToStore,
        certificate_at_end: dto.certificateAtEnd,
      });
      const savedSeries = await manager.save(EventSeries, seriesEntity);

      const eventEntities = sessions.map((session, index) =>
        manager.create(Event, {
          title: `${dto.title} — Session ${index + 1}`,
          description: dto.description ?? undefined,
          club_id: dto.clubId,
          college_id: membership.club.college_id,
          category: dto.categoryId
            ? ({ id: dto.categoryId } as { id: string })
            : undefined,
          start_time: session.start,
          end_time: session.end,
          venue: dto.venue,
          capacity: dto.capacity ?? 0,
          price: 0,
          status: dto.status ?? EventStatus.DRAFT,
          series_id: savedSeries.id,
        }),
      );
      await manager.save(Event, eventEntities);

      return savedSeries;
    });

    this.logger.info(
      { seriesId: saved.id, sessions: sessions.length, clubId: dto.clubId },
      'Event series created',
    );

    return this.seriesRepo.findOne({
      where: { id: saved.id },
      relations: ['club', 'events'],
    }) as Promise<EventSeries>;
  }

  // ── Read ──────────────────────────────────────────────────────────────────

  async findOne(seriesId: string): Promise<EventSeries> {
    const series = await this.seriesRepo.findOne({
      where: { id: seriesId },
      relations: ['club', 'events'],
      order: { events: { start_time: 'ASC' } } as object,
    });
    if (!series) throw new NotFoundException('Series not found');
    return series;
  }

  // paginated
  async getMySeriesRegistrations(
    userId: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<SeriesRegistration>> {
    return paginateRepository(
      this.seriesRegRepo,
      {
        where: { user_id: userId },
        relations: ['series', 'series.club', 'series.events'],
        order: { registered_at: 'DESC' },
      },
      page,
      limit,
    );
  }

  // ── Register ──────────────────────────────────────────────────────────────

  async registerForSeries(
    seriesId: string,
    userId: string,
  ): Promise<SeriesRegistration & { registered_sessions: number }> {
    const series = await this.seriesRepo.findOne({ where: { id: seriesId } });
    if (!series) throw new NotFoundException('Series not found');

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    const newRegistrations: Registration[] = [];

    try {
      const seriesRegRepo = qr.manager.getRepository(SeriesRegistration);
      const regRepo = qr.manager.getRepository(Registration);
      const eventRepo = qr.manager.getRepository(Event);

      const existing = await seriesRegRepo.findOne({
        where: { series_id: seriesId, user_id: userId },
      });
      if (existing) {
        throw new ConflictException(
          'You are already registered for this series',
        );
      }

      const childEvents = await eventRepo.find({
        where: { series_id: seriesId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });

      if (childEvents.length === 0) {
        throw new BadRequestException(
          'This series has no sessions scheduled yet',
        );
      }

      const now = new Date();
      for (const event of childEvents) {
        if (event.capacity > 0 && new Date(event.start_time) > now) {
          const confirmedCount = await regRepo.count({
            where: { event_id: event.id, status: RegistrationStatus.CONFIRMED },
          });
          if (confirmedCount >= event.capacity) {
            throw new BadRequestException(
              `Session "${event.title}" (starting ${event.start_time.toISOString()}) is full.`,
            );
          }
        }
      }

      const seriesReg = seriesRegRepo.create({
        series_id: seriesId,
        user_id: userId,
        status: SeriesRegistrationStatus.CONFIRMED,
      });
      await seriesRegRepo.save(seriesReg);

      for (const event of childEvents) {
        const existingReg = await regRepo.findOne({
          where: { event_id: event.id, user_id: userId },
        });
        if (existingReg) {
          this.logger.warn(
            { eventId: event.id, userId },
            'Skipping session — individual registration already exists',
          );
          continue;
        }

        const reg = regRepo.create({
          event_id: event.id,
          user_id: userId,
          status: RegistrationStatus.CONFIRMED,
        });
        const saved = await regRepo.save(reg);
        saved.qr_code_hash = this.generateQrHash(saved.id, userId, event.id);
        await regRepo.save(saved);

        saved.event = event;
        newRegistrations.push(saved);
      }

      await qr.commitTransaction();

      const postNow = new Date();
      for (const reg of newRegistrations) {
        const event = reg.event;
        const ttl = Math.max(
          0,
          Math.floor((event.end_time.getTime() - postNow.getTime()) / 1000),
        );
        if (ttl > 0 && reg.qr_code_hash) {
          this.redisService.set(QR_CACHE_KEY(reg.qr_code_hash), reg.id, ttl);
        }
        void this.remindersService.scheduleForRegistration(reg);
      }

      this.logger.info(
        { seriesId, userId, sessions: newRegistrations.length },
        'Series registration confirmed',
      );

      return Object.assign(seriesReg, {
        registered_sessions: newRegistrations.length,
      });
    } catch (err) {
      await qr.rollbackTransaction();
      throw err;
    } finally {
      await qr.release();
    }
  }

  // ── Cancel ────────────────────────────────────────────────────────────────

  async cancelSeriesRegistration(
    seriesId: string,
    userId: string,
  ): Promise<{ message: string; cancelled_sessions: number }> {
    const seriesReg = await this.seriesRegRepo.findOne({
      where: { series_id: seriesId, user_id: userId },
    });
    if (!seriesReg)
      throw new NotFoundException('No registration found for this series');
    if (seriesReg.status === SeriesRegistrationStatus.CANCELLED) {
      throw new BadRequestException(
        'This series registration is already cancelled',
      );
    }

    // was loading ALL of the user's registrations then filtering
    // in-memory. Now queries only the registrations for this series's events.
    const seriesEventIds = (
      await this.eventRepo.find({
        where: { series_id: seriesId },
        select: ['id'],
      })
    ).map((e) => e.id);

    const { In } = await import('typeorm');
    const toCancel =
      seriesEventIds.length > 0
        ? await this.registrationRepo.find({
            where: { user_id: userId, event_id: In(seriesEventIds) },
          })
        : [];

    const cancelledQrHashes: string[] = [];

    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    try {
      const seriesRegRepo = qr.manager.getRepository(SeriesRegistration);
      const regRepo = qr.manager.getRepository(Registration);

      seriesReg.status = SeriesRegistrationStatus.CANCELLED;
      await seriesRegRepo.save(seriesReg);

      for (const reg of toCancel) {
        await this.remindersService.cancelForRegistration(reg.id);
        if (reg.qr_code_hash) cancelledQrHashes.push(reg.qr_code_hash);
        // was regRepo.remove(reg) (hard delete) — destroys attendance
        // history and breaks admin reporting. Now soft-cancels like all other
        // registration cancellations in the codebase.
        reg.status = RegistrationStatus.CANCELLED;
        await regRepo.save(reg);
      }

      await qr.commitTransaction();

      for (const hash of cancelledQrHashes) {
        this.redisService.del(QR_CACHE_KEY(hash));
      }

      return {
        message: 'Series registration cancelled successfully',
        cancelled_sessions: toCancel.length,
      };
    } catch (err) {
      await qr.rollbackTransaction();
      throw err;
    } finally {
      await qr.release();
    }
  }

  // ── Certificates ──────────────────────────────────────────────────────────

  /**
   * POST /series/:id/certificates
   * Triggers certificate generation for all series attendees.
   *
   * previously counted attendees and returned a payload but never
   * actually queued the BullMQ job (had an explicit TODO comment). Now queues a
   * 'generate-series-certificates' job to the certificates queue.
   *
   * The CertificateProcessor must handle this job type — it should:
   *   1. Load all sessions for the series
   *   2. Count attendance per student across all sessions
   *   3. Generate one PDF per student with "X of Y sessions attended"
   *
   * NOTE: SeriesModule must register BullModule.registerQueue({ name: 'certificates' })
   * for the @InjectQueue('certificates') injection to work.
   */
  async triggerCertificates(
    seriesId: string,
    userId: string,
    userRole: string,
  ): Promise<{
    series_id: string;
    total_sessions: number;
    attendees: number;
    job_id: string;
  }> {
    const series = await this.seriesRepo.findOne({
      where: { id: seriesId },
      relations: ['events'],
    });
    if (!series) throw new NotFoundException('Series not found');

    await this.assertSeriesLead(series.club_id, userId, userRole);

    if (!series.certificate_at_end) {
      throw new BadRequestException(
        'This series was not configured to issue certificates (certificate_at_end = false)',
      );
    }

    const seriesEventIds = series.events.map((e) => e.id);
    const totalSessions = seriesEventIds.length;

    const attendeeCount = await this.registrationRepo
      .createQueryBuilder('r')
      .select('COUNT(DISTINCT r.user_id)', 'count')
      .where('r.event_id IN (:...eventIds)', { eventIds: seriesEventIds })
      .andWhere('r.status = :status', { status: RegistrationStatus.ATTENDED })
      .getRawOne<{ count: string }>();

    const attendees = parseInt(attendeeCount?.count ?? '0', 10);

    if (attendees === 0) {
      throw new BadRequestException(
        'No attended registrations found across series sessions',
      );
    }

    // queue the BullMQ job instead of leaving a TODO.
    const job = await this.certificatesQueue.add(
      'generate-series-certificates',
      {
        seriesId,
        eventIds: seriesEventIds,
        totalSessions,
        attendees,
        triggeredBy: userId,
      },
    );

    this.logger.info(
      { seriesId, attendees, totalSessions, jobId: job.id },
      'Series certificate generation job queued',
    );

    return {
      series_id: seriesId,
      total_sessions: totalSessions,
      attendees,
      job_id: String(job.id),
    };
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private generateSessionDates(
    dto: CreateSeriesDto,
  ): Array<{ start: Date; end: Date }> {
    const durationMs = dto.sessionDurationMinutes * 60 * 1000;

    if (dto.recurrence.type === RecurrenceType.CUSTOM) {
      if (!dto.recurrence.session_dates?.length) {
        throw new BadRequestException(
          'session_dates is required for CUSTOM recurrence',
        );
      }
      const sessions = dto.recurrence.session_dates
        .slice(0, MAX_SESSIONS)
        .map((d) => {
          const start = new Date(d);
          return { start, end: new Date(start.getTime() + durationMs) };
        });
      sessions.sort((a, b) => a.start.getTime() - b.start.getTime());
      return sessions;
    }

    if (!dto.firstSessionStart || !dto.recurrence.end_date) {
      throw new BadRequestException(
        'firstSessionStart and recurrence.end_date are required for WEEKLY and BIWEEKLY recurrence',
      );
    }

    const intervalMs =
      dto.recurrence.type === RecurrenceType.WEEKLY
        ? 7 * 24 * 60 * 60 * 1000
        : 14 * 24 * 60 * 60 * 1000;

    const endDate = new Date(dto.recurrence.end_date);
    const sessions: Array<{ start: Date; end: Date }> = [];
    let current = new Date(dto.firstSessionStart);

    while (current <= endDate && sessions.length < MAX_SESSIONS) {
      sessions.push({
        start: new Date(current),
        end: new Date(current.getTime() + durationMs),
      });
      current = new Date(current.getTime() + intervalMs);
    }

    return sessions;
  }

  private generateQrHash(
    registrationId: string,
    userId: string,
    eventId: string,
  ): string {
    const qrSecret = this.configService.getOrThrow<string>('QR_SECRET');
    return crypto
      .createHmac('sha256', qrSecret)
      .update(`${registrationId}.${userId}.${eventId}`)
      .digest('hex');
  }

  private async assertSeriesLead(
    clubId: string,
    userId: string,
    userRole: string,
  ): Promise<void> {
    if (userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN) return;

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only club leads or admins can perform this action',
      );
    }
  }
}
