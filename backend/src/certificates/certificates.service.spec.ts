jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { CertificatesService } from './certificates.service';
import { Certificate } from './entities/certificate.entity';
import { CertificateTemplate } from './entities/certificate-template.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { UploadService } from '../upload/upload.service';

describe('CertificatesService', () => {
  let service: CertificatesService;
  let mockCertificateRepo: any;
  let mockMembershipRepo: any;

  beforeEach(async () => {
    mockCertificateRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
    };

    const mockTemplateRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'template-1', event_id: 'event-1' }),
      save: jest.fn(),
    };

    const mockRegistrationRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'reg-1',
        user_id: 'user-1',
        event_id: 'event-1',
        user: { id: 'user-1' },
      }),
      // generateForEvent() looks up ATTENDED registrations to queue certs for
      find: jest.fn().mockResolvedValue([{ id: 'reg-1' }]),
    };

    mockMembershipRepo = {
      // MembershipRole values are stored lowercase ('lead', not 'LEAD')
      findOne: jest.fn().mockResolvedValue({
        id: 'member-1',
        role: 'lead',
        club: { id: 'club-1', college_id: 'college-1' },
      }),
    };

    const mockEventRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'event-1',
        title: 'Test Event',
        club: { id: 'club-1' },
      }),
    };

    const mockUserRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'user-1', email: 'user@example.com' }),
    };

    const mockUploadService = {
      getObjectStream: jest.fn(),
      getSignedUrl: jest
        .fn()
        .mockResolvedValue('https://signed-url.example.com/cert.pdf'),
      extractKey: jest.fn().mockReturnValue('cert-key'),
    };

    const mockQueue = {
      add: jest.fn().mockResolvedValue({ id: 'job-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CertificatesService,
        {
          provide: getRepositoryToken(Certificate),
          useValue: mockCertificateRepo,
        },
        {
          provide: getRepositoryToken(CertificateTemplate),
          useValue: mockTemplateRepo,
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: UploadService, useValue: mockUploadService },
        { provide: getQueueToken('certificates'), useValue: mockQueue },
      ],
    }).compile();
    organiserTesting.membershipRepo = mockMembershipRepo;

    service = module.get<CertificatesService>(CertificatesService);
  });

  describe('generateForEvent', () => {
    it('should generate certificate for event', async () => {
      const userId = 'user-1';
      const eventId = 'event-1';

      const result = await service.generateForEvent(eventId, userId);

      expect(result).toHaveProperty('jobId');
    });
  });

  describe('getMyCertificates', () => {
    it('should return user certificates', async () => {
      mockCertificateRepo.find.mockResolvedValue([
        { id: 'cert-1', user_id: 'user-1' },
      ]);

      const result = await service.getMyCertificates('user-1');

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getCertificateForDownload', () => {
    it('should get certificate for download', async () => {
      mockCertificateRepo.findOne.mockResolvedValue({
        id: 'cert-1',
        user_id: 'user-1',
        s3_path: 'certs/cert-1.pdf',
        registration: { user: { id: 'user-1' } },
      });

      const result = await service.getCertificateForDownload(
        'cert-1',
        'user-1',
      );

      expect(result).toBeDefined();
    });
  });

  describe('verify', () => {
    const issued = (revoked = false) => ({
      id: 'cert-1',
      verification_code: 'MESH-2026-ABCDEF1234',
      revoked,
      issued_at: new Date('2026-03-01'),
      registration: {
        user: { name: 'Asha K', email: 'asha@test.edu', roll_number: 'B22' },
        event: {
          title: 'Robotics 101',
          start_time: new Date('2026-02-28'),
          club: { name: 'Robotics Club' },
        },
      },
    });

    it('confirms a valid code, normalising its case', async () => {
      mockCertificateRepo.findOne = jest.fn().mockResolvedValue(issued());
      const result = await service.verify(' mesh-2026-abcdef1234 ');
      expect(mockCertificateRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { verification_code: 'MESH-2026-ABCDEF1234' },
        }),
      );
      expect(result).toMatchObject({
        valid: true,
        issued_to: 'Asha K',
        event: 'Robotics 101',
        club: 'Robotics Club',
      });
    });

    it('shares nothing about the person beyond their name', async () => {
      mockCertificateRepo.findOne = jest.fn().mockResolvedValue(issued());
      const result = JSON.stringify(
        await service.verify('MESH-2026-ABCDEF1234'),
      );
      expect(result).not.toContain('asha@test.edu');
      expect(result).not.toContain('B22');
    });

    it('reports a withdrawn certificate as not valid', async () => {
      mockCertificateRepo.findOne = jest.fn().mockResolvedValue(issued(true));
      expect(await service.verify('MESH-2026-ABCDEF1234')).toMatchObject({
        valid: false,
        revoked: true,
      });
    });

    it('reports an unknown code as not valid', async () => {
      mockCertificateRepo.findOne = jest.fn().mockResolvedValue(null);
      expect(await service.verify('NOPE')).toEqual({ valid: false });
    });
  });
});
