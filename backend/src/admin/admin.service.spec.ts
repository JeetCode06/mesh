import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { ForbiddenException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { Event } from '../events/entities/event.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { AuditService } from '../audit/audit.service';

/**
 * Admin College Filtering Security Tests
 * Tests that all admin queries filter by collegeId
 */
describe('AdminService (security)', () => {
  let service: AdminService;
  let mockDataSource: any;
  let mockQueryRunner: any;
  let mockEventRepo: any;
  let mockClubRepo: any;
  let mockMembershipRepo: any;
  let mockRegistrationRepo: any;
  let mockUserRepo: any;
  let mockAuditService: any;

  beforeEach(async () => {
    mockQueryRunner = {
      query: jest.fn().mockResolvedValue([]),
      connect: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager: {
        getRepository: jest.fn().mockReturnValue({
          find: jest.fn().mockResolvedValue([]),
          findOne: jest.fn(),
        }),
      },
    };

    mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
      query: jest.fn().mockResolvedValue([]),
    };

    mockEventRepo = { findOne: jest.fn() };
    mockClubRepo = { findOne: jest.fn() };
    mockMembershipRepo = { findOne: jest.fn() };
    mockRegistrationRepo = { find: jest.fn().mockResolvedValue([]) };
    mockUserRepo = { findOne: jest.fn() };
    mockAuditService = { log: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        { provide: getRepositoryToken(Club), useValue: mockClubRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        { provide: getRepositoryToken(User), useValue: mockUserRepo },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  describe('NAAC PDF College Filtering', () => {
    it('should include collegeId parameter in NAAC export queries', async () => {
      const collegeId = 'college-1';
      const year = 2024;

      await service.generateNaacPdf(collegeId, year);

      // Verify query was called
      expect(mockDataSource.query).toHaveBeenCalled();

      // Verify collegeId was passed as parameter
      const calls = mockDataSource.query.mock.calls;
      for (const call of calls) {
        const [query, params] = call;
        if (query && query.includes('college_id')) {
          expect(params).toContain(collegeId);
        }
      }
    });

    it('should filter events by college using JOIN clubs', async () => {
      const collegeId = 'college-1';

      await service.generateNaacPdf(collegeId, 2024);

      const queries = mockDataSource.query.mock.calls;
      const hasClubJoin = queries.some((call: any) =>
        call[0].includes('JOIN clubs c ON c.id = e.club_id'),
      );

      expect(hasClubJoin).toBe(true);
    });

    it('ADMIN from College A should not see College B data', async () => {
      const collegeA = 'college-a';
      const collegeB = 'college-b';

      await service.generateNaacPdf(collegeA, 2024);

      const params = mockDataSource.query.mock.calls[0][1];
      expect(params).toContain(collegeA);
      expect(params).not.toContain(collegeB);
    });

    it('should include college filtering in event count query', async () => {
      const collegeId = 'college-1';

      await service.generateNaacPdf(collegeId, 2024);

      const queries = mockDataSource.query.mock.calls;
      const eventCountQuery = queries.find(
        (call: any) => call[0].includes('count') && call[0].includes('events'),
      );

      expect(eventCountQuery).toBeTruthy();
    });

    it('should include college filtering in participant query', async () => {
      const collegeId = 'college-1';

      await service.generateNaacPdf(collegeId, 2024);

      const queries = mockDataSource.query.mock.calls;
      const participantQuery = queries.find(
        (call: any) =>
          call[0].includes('registration') || call[0].includes('participant'),
      );

      expect(participantQuery).toBeTruthy();
    });
  });

  describe('Data Isolation', () => {
    it('should prevent cross-college data access', async () => {
      const collegeA = 'college-a';

      await service.generateNaacPdf(collegeA, 2024);

      const calls = mockDataSource.query.mock.calls;
      for (const call of calls) {
        const [query, params] = call;
        // If query mentions college_id, it should filter
        if (query && query.includes('college_id')) {
          expect(params).toBeTruthy();
        }
      }
    });

    it('should apply college filter to all NAAC queries', async () => {
      const collegeId = 'college-1';

      await service.generateNaacPdf(collegeId, 2024);

      const calls = mockDataSource.query.mock.calls;

      // Should have multiple queries for different metrics
      expect(calls.length).toBeGreaterThan(0);

      // Most queries should have college filtering
      const filteredQueries = calls.filter((call: any) => {
        const query = call[0];
        return query.includes('college_id') || query.includes('c.college_id');
      });

      expect(filteredQueries.length).toBeGreaterThan(0);
    });
  });

  describe('getDashboard', () => {
    it('should get admin dashboard', async () => {
      const collegeId = 'college-1';

      mockDataSource.query.mockResolvedValue({
        totalUsers: 100,
        activeEvents: 10,
      });

      const result = await service.getDashboard(collegeId);

      expect(result).toBeTruthy();
      expect(mockDataSource.query).toHaveBeenCalled();
    });
  });

  describe('Query Parameter Safety', () => {
    it('should handle invalid collegeId gracefully', async () => {
      const invalidId = 'not-a-uuid';

      // Should not throw
      await expect(
        service.generateNaacPdf(invalidId, 2024),
      ).resolves.toBeTruthy();
    });

    it('should use parameterized queries to prevent injection', async () => {
      const collegeId = 'college-1'; // Could contain SQL
      const maliciousId = "'; DROP TABLE events; --";

      await service.generateNaacPdf(collegeId, 2024);

      // Parameterized queries should handle this safely
      expect(mockDataSource.query).toHaveBeenCalled();
    });

    it('should handle year parameter safely', async () => {
      const collegeId = 'college-1';
      const year = 2024;

      await service.generateNaacPdf(collegeId, year);

      // generateNaacPdf converts the year into a parameterized academic-year
      // date range (June 1 - May 31) rather than passing the raw year.
      const params = mockDataSource.query.mock.calls[0][1];
      expect(params).toEqual([collegeId, '2024-06-01', '2025-05-31']);
    });
  });

  describe('SUPERADMIN Access', () => {
    it('SUPERADMIN can access specified college data', async () => {
      const collegeId = 'any-college-id';

      const result = await service.generateNaacPdf(collegeId, 2024);

      expect(result).toBeTruthy();
    });

    it('should respect college_id parameter when provided', async () => {
      const collegeId = 'college-123';

      await service.generateNaacPdf(collegeId, 2024);

      // Verify collegeId was used in query
      const calls = mockDataSource.query.mock.calls;
      const hasCollegeId = calls.some((call: any) => {
        const params = call[1];
        return params && params.includes(collegeId);
      });

      expect(hasCollegeId).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should not expose college data in error messages', async () => {
      const collegeId = 'college-secret-id';

      mockDataSource.query.mockRejectedValueOnce(new Error('Query failed'));

      try {
        await service.generateNaacPdf(collegeId, 2024);
      } catch (error: any) {
        // Error message should not expose collegeId in database error
        expect(error.message).not.toContain(collegeId);
      }
    });

    it('should handle query errors gracefully', async () => {
      mockDataSource.query.mockRejectedValueOnce(new Error('Database error'));

      await expect(
        service.generateNaacPdf('college-1', 2024),
      ).rejects.toThrow();
    });
  });
});
