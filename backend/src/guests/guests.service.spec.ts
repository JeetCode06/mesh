import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException } from '@nestjs/common';
import { GuestsService } from './guests.service';
import { GuestRegistration } from './entities/guest-registration.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { EmailService } from '../email/email.service';
import { FeatureFlagService } from '../billing/feature-flag.service';
import * as crypto from 'crypto';

/**
 * Guest QR Code Timing Security Tests
 * Tests that QR code hash is only returned after email verification
 */
describe('GuestsService (security)', () => {
  let service: GuestsService;
  let mockGuestRepo: any;
  let mockEventRepo: any;
  let mockMembershipRepo: any;
  let mockRegistrationRepo: any;
  let mockEmailService: any;

  beforeEach(async () => {
    mockGuestRepo = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    };

    mockEventRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'event-1',
        capacity: 100,
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ role: 'LEAD' }),
    };

    mockRegistrationRepo = {
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };

    mockEmailService = {
      sendGuestVerificationEmail: jest.fn().mockResolvedValue(true),
      sendGuestRegistrationConfirmation: jest.fn().mockResolvedValue(true),
    };

    const mockFeatureFlagService = {
      isEnabled: jest.fn().mockReturnValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GuestsService,
        {
          provide: getRepositoryToken(GuestRegistration),
          useValue: mockGuestRepo,
        },
        {
          provide: getRepositoryToken(Event),
          useValue: mockEventRepo,
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        {
          provide: EmailService,
          useValue: mockEmailService,
        },
        {
          provide: FeatureFlagService,
          useValue: mockFeatureFlagService,
        },
      ],
    }).compile();

    service = module.get<GuestsService>(GuestsService);
  });

  describe('Register Phase - No QR Exposure', () => {
    it('should NOT return qr_code_hash immediately upon registration', async () => {
      const event = {
        id: 'event-1',
        capacity: 100,
        title: 'Test Event',
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      } as Event;
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        name: 'Test Guest',
        email_verified_at: null,
        qr_code_hash: 'should-not-be-exposed',
      } as GuestRegistration;

      mockEventRepo.findOne.mockResolvedValue(event);
      mockGuestRepo.create.mockReturnValue(guest);
      mockGuestRepo.save.mockResolvedValue(guest);

      const result = await service.register('event-1', {
        email: 'guest@example.com',
        name: 'Test Guest',
        institution: 'External Org',
        mobile: '+1234567890',
      });

      // qr_code_hash should NOT be in response
      expect(result).not.toHaveProperty('qr_code_hash');
      expect(result).toHaveProperty('message');
      expect(result.message).toContain('verify');
    });

    it('should return only message without QR data', async () => {
      const event = {
        id: 'event-1',
        capacity: 100,
        title: 'Test Event',
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      } as Event;
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: null,
        qr_code_hash: 'secret-hash',
      } as GuestRegistration;

      mockEventRepo.findOne.mockResolvedValue(event);
      mockGuestRepo.create.mockReturnValue(guest);
      mockGuestRepo.save.mockResolvedValue(guest);

      const result = await service.register('event-1', {
        email: 'guest@example.com',
        name: 'Test Guest',
        institution: 'Org',
        mobile: '+1234567890',
      });

      expect(Object.keys(result)).toEqual(['message']);
    });

    it('should not leak qr_code_hash in JSON serialization', async () => {
      const event = {
        id: 'event-1',
        capacity: 100,
        title: 'Test Event',
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      } as Event;
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        qr_code_hash: 'super-secret-hash-value-12345',
      } as GuestRegistration;

      mockEventRepo.findOne.mockResolvedValue(event);
      mockGuestRepo.create.mockReturnValue(guest);
      mockGuestRepo.save.mockResolvedValue(guest);

      const result = await service.register('event-1', {
        email: 'guest@example.com',
        name: 'Test',
        institution: 'Org',
        mobile: '+1234567890',
      });

      const json = JSON.stringify(result);
      expect(json).not.toContain('super-secret-hash-value-12345');
    });
  });

  describe('Verification Phase - QR Only After Verification', () => {
    it('should return qr_code_hash ONLY after email verification', async () => {
      const hash = 'verified-hash-12345';
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: null,
        qr_code_hash: hash,
        verification_token: 'correct-token',
      } as GuestRegistration;

      const verifiedGuest = { ...guest, email_verified_at: new Date() };

      mockGuestRepo.findOne.mockResolvedValueOnce(guest);
      mockGuestRepo.save.mockResolvedValue(verifiedGuest);

      const result = await service.verifyEmail('guest-1', 'correct-token');

      // qr_code_hash returned AFTER verification
      expect(result).toHaveProperty('qr_code_hash');
      expect(result.qr_code_hash).toBe(hash);
    });

    it('should NOT return qr_code_hash on failed verification', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: null,
        qr_code_hash: 'secret-hash',
        verification_token: 'correct-token',
      } as GuestRegistration;

      mockGuestRepo.findOne.mockResolvedValue(guest);

      await expect(
        service.verifyEmail('guest-1', 'wrong-token'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should send verification email on registration', async () => {
      const event = {
        id: 'event-1',
        capacity: 100,
        title: 'Test Event',
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      } as Event;
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        name: 'Test Guest',
        email_verified_at: null,
        verification_token: 'secure-token-123456789',
      } as GuestRegistration;

      mockEventRepo.findOne.mockResolvedValue(event);
      mockGuestRepo.create.mockReturnValue(guest);
      mockGuestRepo.save.mockResolvedValue(guest);

      await service.register('event-1', {
        email: 'guest@example.com',
        name: 'Test Guest',
        institution: 'Org',
        mobile: '+1234567890',
      });

      // Verify email sent
      expect(mockEmailService.sendGuestVerificationEmail).toHaveBeenCalledWith(
        'guest@example.com',
        'Test Guest',
        'Test Event',
        'secure-token-123456789',
      );
    });
  });

  describe('Unverified Guest Cannot Access QR', () => {
    it('should deny QR access to unverified guests', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified: false,
        qr_code_hash: 'unverified-hash',
      } as GuestRegistration;

      mockGuestRepo.findOne.mockResolvedValue(guest);

      await expect(service.getQRCode('guest-1')).rejects.toThrow();
    });

    it('should allow QR access to verified guests', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: new Date(),
        qr_code_hash: 'verified-hash-123',
      } as GuestRegistration;

      mockGuestRepo.findOne.mockResolvedValue(guest);

      const result = await service.getQRCode('guest-1');

      expect(result).toHaveProperty('qr_code_hash');
      expect(result.qr_code_hash).toBe('verified-hash-123');
    });
  });

  describe('Verification Status', () => {
    it('should track email_verified flag properly', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: null,
        qr_code_hash: 'hash',
        verification_token: 'token123',
      } as GuestRegistration;

      const verifiedGuest = { ...guest, email_verified_at: new Date() };

      mockGuestRepo.findOne.mockResolvedValueOnce(guest);
      mockGuestRepo.save.mockResolvedValue(verifiedGuest);

      const result = await service.verifyEmail('guest-1', 'token123');

      expect(result).toHaveProperty('qr_code_hash');
    });

    it('should show unverified status prevents QR usage', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        email_verified_at: null,
        status: 'confirmed',
      } as GuestRegistration;

      mockGuestRepo.findOne.mockResolvedValue(guest);

      const status = await service.getGuestStatus('guest-1');

      expect(status.email_verified).toBe(false);
      expect(status).not.toHaveProperty('qr_code_hash');
    });
  });

  describe('Token Security', () => {
    it('should use secure token for verification', async () => {
      const event = {
        id: 'event-1',
        capacity: 100,
        title: 'Test Event',
        status: EventStatus.PUBLISHED,
        allow_guest_registration: true,
        college_id: 'college-1',
        end_time: new Date(Date.now() + 86400000),
      } as Event;
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        verification_token: 'secure-token-with-substantial-length-12345',
      } as GuestRegistration;

      mockEventRepo.findOne.mockResolvedValue(event);
      mockGuestRepo.create.mockReturnValue(guest);
      mockGuestRepo.save.mockResolvedValue(guest);

      await service.register('event-1', {
        email: 'guest@example.com',
        name: 'Test',
        institution: 'Org',
        mobile: '+1234567890',
      });

      // Verify email called with token
      const emailCall =
        mockEmailService.sendGuestVerificationEmail.mock.calls[0];
      expect(emailCall[3]).toBeTruthy(); // Token should exist (4th parameter)
      expect(emailCall[3].length).toBeGreaterThan(20); // Should be substantial length
    });

    it('should reject invalid verification tokens', async () => {
      const guest = {
        id: 'guest-1',
        email: 'guest@example.com',
        verification_token: 'correct-token',
        email_verified_at: null,
      } as GuestRegistration;

      mockGuestRepo.findOne.mockResolvedValue(guest);

      await expect(
        service.verifyEmail('guest-1', 'invalid-token'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
