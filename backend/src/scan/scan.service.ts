import { organiserClubIds } from '../events/event-organisers';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Registration } from '../registrations/entities/registration.entity';
import {
  ClubMembership,
  SCANNER_ROLES,
} from '../clubs/entities/club-membership.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { RedisService } from '../redis/redis.service';
import { GuestsService } from '../guests/guests.service';
import { GuestRegistrationStatus } from '../common/enums/guest-registration-status.enum';
import { AuditService } from '../audit/audit.service';

const qrCacheKey = (hash: string): string => `qr:${hash}`;

export interface ScanResult {
  message: string;
  attendee: {
    name: string;
    email: string;
    event: string;
    checked_in_at: Date;
    scanned_by_role: string;
    is_guest: boolean;
  };
}

@Injectable()
export class ScanService {
  private readonly logger = new Logger(ScanService.name);

  constructor(
    @InjectRepository(Registration)
    private readonly regRepo: Repository<Registration>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    private readonly redisService: RedisService,
    private readonly guestsService: GuestsService,
    private readonly auditService: AuditService,
  ) {}

  async scan(qrHash: string, scannedByUserId: string): Promise<ScanResult> {
    // ── Step 1: Resolve registration ID ────────────────────────────────────
    //
    // Check Redis cache first for a fast primary-key lookup.
    // On cache hit we still load the full row from Postgres — this is
    // intentional (S.2 fix): we always read the current status from the DB
    // before acting on it, so a stale cache key (e.g. from a cancelled ticket
    // whose Redis entry wasn't yet evicted) can never result in a check-in.
    //
    // On cache miss, fall back to a direct hash lookup in Postgres.
    // If still not found, try the guest_registrations table.

    let registration: Registration | null = null;
    const cachedId = await this.redisService.get(qrCacheKey(qrHash));

    if (cachedId) {
      registration = await this.regRepo.findOne({
        where: { id: cachedId },
        relations: ['event', 'user', 'event.club'],
      });
    }

    if (!registration) {
      registration = await this.regRepo.findOne({
        where: { qr_code_hash: qrHash },
        relations: ['event', 'user', 'event.club'],
      });
    }

    // ── Guest fallback ────────────────────────────────────────────────────
    //
    // if no regular registration matched the hash,
    // check guest_registrations. Guests have no user account — the QR
    // hash is the only identifier.

    if (!registration) {
      return this.scanGuest(qrHash, scannedByUserId);
    }

    return this.checkIn(registration, scannedByUserId);
  }

  /**
   * Checks someone in by hand, for when their QR code will not scan. Same
   * rules as scanning: the right people, the right time, a confirmed ticket.
   */
  async checkInManually(
    registrationId: string,
    scannedByUserId: string,
  ): Promise<ScanResult> {
    const registration = await this.regRepo.findOne({
      where: { id: registrationId },
      relations: ['event', 'user', 'event.club'],
    });
    if (!registration) throw new NotFoundException('Registration not found');
    return this.checkIn(registration, scannedByUserId);
  }

  private async checkIn(
    registration: Registration,
    scannedByUserId: string,
  ): Promise<ScanResult> {
    // ── Step 2: Time window check ────────────────────────────────────────────

    const now = new Date();
    const windowStart = new Date(registration.event.start_time);
    windowStart.setHours(windowStart.getHours() - 2);
    const windowEnd = new Date(registration.event.end_time);

    if (now < windowStart) {
      throw new BadRequestException(
        `Check-in opens at ${windowStart.toISOString()}. The event has not started yet.`,
      );
    }
    if (now > windowEnd) {
      throw new BadRequestException('This event has already ended.');
    }

    // ── Step 3: Scanner role check ────────────────────────────────────────────

    // Volunteers and core team of the host or any co-host can check people in.
    const membership = await this.membershipRepo.findOne({
      where: {
        user_id: scannedByUserId,
        club_id: In(
          await organiserClubIds(
            this.membershipRepo.manager,
            registration.event,
          ),
        ),
        role: In(SCANNER_ROLES),
      },
    });
    if (!membership || !SCANNER_ROLES.includes(membership.role)) {
      throw new ForbiddenException(
        'Only the organising clubs’ volunteers and core team can check people in.',
      );
    }

    // ── Step 4: Ticket status checks ─────────────────────────────────────────

    if (registration.status === RegistrationStatus.CANCELLED) {
      throw new BadRequestException('This ticket has been cancelled.');
    }

    // log duplicate scan attempts
    if (registration.status === RegistrationStatus.ATTENDED) {
      this.auditService.log({
        actorId: scannedByUserId,
        actorRole: membership.role,
        action: 'scan.duplicate_attempt',
        entityType: 'Registration',
        entityId: registration.id,
        before: {
          status: RegistrationStatus.ATTENDED,
          checked_in_at: registration.checked_in_at,
        },
        after: { attemptedAt: new Date() },
      });
      this.logger.warn(
        `Duplicate scan attempt for registration ${registration.id} by user ${scannedByUserId}`,
      );
      throw new BadRequestException('This ticket has already been scanned.');
    }

    if (
      registration.status === RegistrationStatus.PENDING ||
      registration.status === RegistrationStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        'Payment has not been completed for this ticket.',
      );
    }
    if (registration.status !== RegistrationStatus.CONFIRMED) {
      throw new BadRequestException('This ticket is not confirmed.');
    }

    // ── Step 5: Mark attended ────────────────────────────────────────────────

    registration.status = RegistrationStatus.ATTENDED;
    registration.checked_in_at = new Date();
    await this.regRepo.save(registration);

    return {
      message: '✅ Check-in successful',
      attendee: {
        name: registration.user.name,
        email: registration.user.email,
        event: registration.event.title,
        checked_in_at: registration.checked_in_at,
        scanned_by_role: membership.role,
        is_guest: false,
      },
    };
  }

  // ── Private: guest scan path ─────────────────────────────────────────────

  private async scanGuest(
    qrHash: string,
    scannedByUserId: string,
  ): Promise<ScanResult> {
    const guest = await this.guestsService.findByQrHash(qrHash);

    if (!guest) throw new NotFoundException('Invalid QR code');

    // Time window — same rules as regular registrations
    const now = new Date();
    const windowStart = new Date(guest.event.start_time);
    windowStart.setHours(windowStart.getHours() - 2);
    const windowEnd = new Date(guest.event.end_time);

    if (now < windowStart) {
      throw new BadRequestException(
        `Check-in opens at ${windowStart.toISOString()}. The event has not started yet.`,
      );
    }
    if (now > windowEnd) {
      throw new BadRequestException('This event has already ended.');
    }

    // Scanner role check — same rules
    // Volunteers and core team of the host or any co-host can check people in.
    const membership = await this.membershipRepo.findOne({
      where: {
        user_id: scannedByUserId,
        club_id: In(
          await organiserClubIds(this.membershipRepo.manager, guest.event),
        ),
        role: In(SCANNER_ROLES),
      },
    });
    if (!membership || !SCANNER_ROLES.includes(membership.role)) {
      throw new ForbiddenException(
        'Only the organising clubs’ volunteers and core team can check people in.',
      );
    }

    // Status checks
    if (guest.status === GuestRegistrationStatus.CANCELLED) {
      throw new BadRequestException('This guest ticket has been cancelled.');
    }
    if (guest.status === GuestRegistrationStatus.ATTENDED) {
      throw new BadRequestException(
        'This guest ticket has already been scanned.',
      );
    }

    // Mark attended
    const updated = await this.guestsService.markAttended(guest);

    return {
      message: '✅ Check-in successful (guest)',
      attendee: {
        name: guest.name,
        email: guest.email,
        event: guest.event.title,
        checked_in_at: updated.checked_in_at!,
        scanned_by_role: membership.role,
        is_guest: true,
      },
    };
  }
}
