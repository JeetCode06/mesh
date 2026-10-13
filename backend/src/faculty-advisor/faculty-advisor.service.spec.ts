import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { FacultyAdvisorService } from './faculty-advisor.service';
import { FacultyAdvisor } from './entities/faculty-advisor.entity';
import { PointDispute } from '../activity-points/entities/point-dispute.entity';
import { User } from '../users/entities/user.entity';
import { AuditService } from '../audit/audit.service';

describe('FacultyAdvisorService', () => {
  let service: FacultyAdvisorService;
  let mockFaRepo: any;
  let mockDisputeRepo: any;
  let mockUserRepo: any;
  let mockAuditService: any;

  beforeEach(async () => {
    mockFaRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    mockDisputeRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
    };

    mockUserRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1', role: 'STUDENT' }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    mockAuditService = {
      log: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FacultyAdvisorService,
        { provide: getRepositoryToken(FacultyAdvisor), useValue: mockFaRepo },
        {
          provide: getRepositoryToken(PointDispute),
          useValue: mockDisputeRepo,
        },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<FacultyAdvisorService>(FacultyAdvisorService);
  });

  describe('assign', () => {
    it('should assign faculty advisor', async () => {
      mockFaRepo.create.mockReturnValue({
        user_id: 'user-1',
        department: 'CS',
      });
      mockFaRepo.save.mockResolvedValue({ id: 'fa-1', user_id: 'user-1' });

      const result = await service.assign({
        user_id: 'user-1',
        department: 'CS',
        batch_year: 2023,
      });

      expect(result).toHaveProperty('id');
    });
  });

  describe('findByDepartmentAndBatch', () => {
    it('should find faculty advisors', async () => {
      mockFaRepo.find.mockResolvedValue([{ id: 'fa-1' }]);

      const result = await service.findByDepartmentAndBatch('CS', 2023);

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('remove', () => {
    it('should remove faculty advisor', async () => {
      mockFaRepo.findOne.mockResolvedValue({ id: 'fa-1' });

      await service.remove('fa-1');

      expect(mockFaRepo.findOne).toHaveBeenCalled();
    });
  });
});
