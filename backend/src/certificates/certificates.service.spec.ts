import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bull';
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
});
