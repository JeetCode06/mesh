import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import * as QRCode from 'qrcode';
import { GuestRegistration } from './entities/guest-registration.entity';
import { RegisterGuestDto } from './dto/register-guest.dto';
import { Event, EventStatus } from '../events/entities/event.entity';
import { GuestRegistrationStatus } from '../common/enums/guest-registration-status.enum';
import { EmailService } from '../email/email.service';
import { FeatureFlagService } from '../billing/feature-flag.service';
import { PlanFeature } from '../common/enums/plan-feature.enum';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UserRole } from '../users/entities/user.entity';

@Injectable()
export class GuestsService {
  private readonly logger = new Logger(GuestsService.name);

  constructor(
    @InjectRepository(GuestRegistration)
    private readonly guestRepo: Repository<GuestRegistration>,

    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    private readonly emailService: EmailService,
    private readonly featureFlagService: FeatureFlagService,
  ) {}

  async register(
    eventId: string,
    dto: RegisterGuestDto,
  ): Promise<{ message: string }> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    if (event.status !== EventStatus.PUBLISHED) {
      throw new BadRequestException(
        'Registrations are not open for this event',
      );
    }

    if (!event.allow_guest_registration) {
      throw new BadRequestException(
        'This event does not accept external attendees',
      );
    }

    const hasFeature = await this.featureFlagService.isEnabled(
      event.college_id,
      PlanFeature.GUEST_ATTENDEES,
    );
    if (!hasFeature) {
      throw new ForbiddenException(
        'Guest registrations require the ENTERPRISE plan. Please upgrade to access this feature.',
      );
    }

    if (new Date() > new Date(event.end_time)) {
      throw new BadRequestException('This event has already ended');
    }

    // check event capacity before allowing guest registration
    if (event.capacity) {
      const regularCount = await this.registrationRepo.count({
        where: [
          { event_id: eventId, status: RegistrationStatus.CONFIRMED },
          { event_id: eventId, status: RegistrationStatus.ATTENDED },
        ],
      });
      const guestCount = await this.guestRepo.count({
        where: [
          { event_id: eventId, status: GuestRegistrationStatus.CONFIRMED },
          { event_id: eventId, status: GuestRegistrationStatus.ATTENDED },
        ],
      });
      if (regularCount + guestCount >= event.capacity) {
        throw new BadRequestException('This event is at full capacity');
      }
    }

    const qr_code_hash = randomBytes(32).toString('hex');
    // Generate verification token for email ownership verification
    const verification_token = randomBytes(32).toString('hex');

    const guest = this.guestRepo.create({
      event_id: eventId,
      name: dto.name,
      email: dto.email,
      institution: dto.institution,
      mobile: dto.mobile,
      qr_code_hash,
      verification_token,
      email_verified_at: null,
      status: GuestRegistrationStatus.CONFIRMED,
    });
    await this.guestRepo.save(guest);

    // Send verification email instead of ticket email
    void this.sendVerificationEmail(guest, event);

    // Do not return qr_code_hash until email is verified (prevent QR theft)
    return {
      message:
        'Registered successfully. Please verify your email to receive your QR ticket.',
    };
  }

  // Helper method to verify email by token (finds guest by token)
  async verifyEmailByToken(
    verification_token: string,
  ): Promise<GuestRegistration & { qr_code_hash: string }> {
    const guest = await this.guestRepo.findOne({
      where: { verification_token },
      relations: ['event'],
    });

    if (!guest) {
      throw new NotFoundException('Invalid verification token');
    }

    return this.verifyEmail(guest.id, verification_token);
  }

  // Verify email ownership before allowing QR code access
  async verifyEmail(
    guestId: string,
    verification_token: string,
  ): Promise<GuestRegistration & { qr_code_hash: string }> {
    const guest = await this.guestRepo.findOne({
      where: { id: guestId },
      relations: ['event'],
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    if (guest.verification_token !== verification_token) {
      throw new BadRequestException('Invalid verification token');
    }

    if (guest.email_verified_at) {
      throw new BadRequestException('Email already verified');
    }

    guest.email_verified_at = new Date();
    guest.verification_token = null;
    const saved = await this.guestRepo.save(guest);

    void this.sendTicketEmail(guest, guest.event);

    // Return qr_code_hash only AFTER email verification
    return { ...saved, qr_code_hash: saved.qr_code_hash };
  }

  // Get QR code only if email verified
  async getQRCode(guestId: string): Promise<{ qr_code_hash: string }> {
    const guest = await this.guestRepo.findOne({
      where: { id: guestId },
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    if (!guest.email_verified_at) {
      throw new BadRequestException(
        'Email must be verified before accessing QR code',
      );
    }

    return { qr_code_hash: guest.qr_code_hash };
  }

  // Get guest status without exposing QR if unverified
  async getGuestStatus(guestId: string): Promise<any> {
    const guest = await this.guestRepo.findOne({
      where: { id: guestId },
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    const status = {
      id: guest.id,
      email: guest.email,
      name: guest.name,
      email_verified: !!guest.email_verified_at,
      status: guest.status,
    };

    // Only include qr_code_hash if email is verified
    if (guest.email_verified_at) {
      (status as any).qr_code_hash = guest.qr_code_hash;
    }

    return status;
  }

  async findByEvent(
    eventId: string,
    requesterId: string,
    requesterRole: UserRole,
    page: number = 1,
    limit: number = 50,
  ) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    if (
      requesterRole !== UserRole.ADMIN &&
      requesterRole !== UserRole.SUPERADMIN
    ) {
      const membership = await this.membershipRepo.findOne({
        where: {
          user_id: requesterId,
          club_id: event.club_id,
          role: MembershipRole.LEAD,
        },
      });
      if (!membership) {
        throw new ForbiddenException(
          'Only the club lead or a college admin can view the guest list',
        );
      }
    }

    const skip = (page - 1) * limit;
    const [data, total] = await this.guestRepo.findAndCount({
      where: { event_id: eventId },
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

  async findByQrHash(qrHash: string): Promise<GuestRegistration | null> {
    return this.guestRepo.findOne({
      where: { qr_code_hash: qrHash },
      relations: ['event', 'event.club'],
    });
  }

  async markAttended(guest: GuestRegistration): Promise<GuestRegistration> {
    guest.status = GuestRegistrationStatus.ATTENDED;
    guest.checked_in_at = new Date();
    return this.guestRepo.save(guest);
  }

  // Send verification email to prove email ownership
  private async sendVerificationEmail(
    guest: GuestRegistration,
    event: Event,
  ): Promise<void> {
    try {
      await this.emailService.sendGuestVerificationEmail(
        guest.email,
        guest.name,
        event.title,
        guest.verification_token!,
      );
    } catch (err: unknown) {
      this.logger.error('Failed to send guest verification email', err);
    }
  }

  private async sendTicketEmail(
    guest: GuestRegistration,
    event: Event,
  ): Promise<void> {
    try {
      const qrDataUrl = await QRCode.toDataURL(guest.qr_code_hash, {
        width: 300,
      });

      // pass guest name so email template shows name, not email
      await this.emailService.sendTicketEmail(
        guest.email,
        event.title,
        qrDataUrl,
        guest.name,
      );
    } catch (err: unknown) {
      this.logger.error('Failed to send guest ticket email', err);
    }
  }
}
