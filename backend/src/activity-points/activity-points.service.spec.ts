import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ActivityPointsService } from './activity-points.service';
import {
  ActivityCategory,
  ActivityPointRule,
} from './entities/activity-point-rule.entity';
import { DisputeStatus, PointDispute } from './entities/point-dispute.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';

const I = ActivityCategory.INSTITUTE;
const D = ActivityCategory.DEPARTMENT;

const rule = (
  activity_type: string,
  points: number,
  category = I,
  max_points: number | null = null,
) => ({ activity_type, label: activity_type, points, category, max_points });

const claim = (
  type: string,
  status: DisputeStatus,
  category = I,
  extra: Partial<PointDispute> = {},
) => ({
  id: `${type}-${status}`,
  claimed_activity_type: type,
  status,
  category,
  activity_details: `${type} details`,
  proof_url: 'https://example.edu/proof.pdf',
  club_id: null,
  semester: null,
  ...extra,
});

describe('ActivityPointsService', () => {
  let service: ActivityPointsService;
  let rules: Record<string, jest.Mock>;
  let claims: Record<string, jest.Mock>;
  let registrations: { count: jest.Mock };
  let users: { findOne: jest.Mock };

  beforeEach(async () => {
    rules = {
      find: jest
        .fn()
        .mockResolvedValue([
          rule('attendance', 2),
          rule('volunteer', 3),
          rule('mooc', 10, D, 15),
          rule('club_member', 4),
        ]),
      findOne: jest.fn(),
    };
    claims = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve(v)),
    };
    registrations = { count: jest.fn().mockResolvedValue(0) };
    users = { findOne: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityPointsService,
        { provide: getRepositoryToken(ActivityPointRule), useValue: rules },
        { provide: getRepositoryToken(PointDispute), useValue: claims },
        { provide: getRepositoryToken(Registration), useValue: registrations },
        { provide: getRepositoryToken(User), useValue: users },
        {
          provide: CollegesService,
          useValue: fakeColleges({
            name: 'Test College',
            programmes: {},
            departments: { CS: 'Computer Science' },
            activity_points: {
              minimums: { institute: 5, department: 10, total: 20 },
              attendance_rule: 'attendance',
              report_title: 'Activity Points Record',
            },
          }),
        },
      ],
    }).compile();

    service = module.get(ActivityPointsService);
  });

  describe('submitClaim', () => {
    it('rejects unknown activity types', async () => {
      rules.findOne.mockResolvedValue(null);
      await expect(
        service.submitClaim('u1', {
          claimedActivityType: 'nope',
          activityDetails: 'x',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('opens a pending claim with the rule’s category', async () => {
      rules.findOne.mockResolvedValue(rule('mooc', 10, D));
      const result = await service.submitClaim('u1', {
        claimedActivityType: 'mooc',
        activityDetails: 'Finished a course',
        proofUrl: 'https://example.edu/cert.pdf',
      });
      expect(result).toMatchObject({
        status: DisputeStatus.PENDING,
        category: D,
        user_id: 'u1',
      });
    });

    it('refuses a second open claim for the same type', async () => {
      rules.findOne.mockResolvedValue(rule('mooc', 10, D));
      claims.findOne.mockResolvedValue({ id: 'open' });
      await expect(
        service.submitClaim('u1', {
          claimedActivityType: 'mooc',
          activityDetails: 'Again',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('requires proof to be a web link', async () => {
      rules.findOne.mockResolvedValue(rule('mooc', 10, D));
      await expect(
        service.submitClaim('u1', {
          claimedActivityType: 'mooc',
          activityDetails: 'x',
          proofUrl: 'javascript:alert(1)',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getMyPoints', () => {
    it('credits the attendance rule once per checked-in event', async () => {
      registrations.count.mockResolvedValue(3);
      const result = await service.getMyPoints('u1');
      expect(result.breakdown).toContainEqual(
        expect.objectContaining({
          source: 'attendance',
          points: 6,
          confirmed: true,
        }),
      );
      expect(result.confirmed.institute).toBe(6);
    });

    it('confirms lead-approved claims and estimates open ones', async () => {
      claims.find.mockResolvedValue([
        claim('volunteer', DisputeStatus.APPROVED),
        claim('club_member', DisputeStatus.PENDING, I, { club_id: 'c1' }),
      ]);
      const result = await service.getMyPoints('u1');
      expect(result.confirmed.institute).toBe(3);
      expect(result.estimated.institute).toBe(7);
    });

    it('applies max_points across claims, confirmed ones first', async () => {
      claims.find.mockResolvedValue([
        claim('mooc', DisputeStatus.PENDING, D),
        claim('mooc', DisputeStatus.APPROVED, D),
      ]);
      const result = await service.getMyPoints('u1');
      // Approved 10 counts first; the pending one is capped to the remaining 5.
      expect(result.confirmed.department).toBe(10);
      expect(result.estimated.department).toBe(15);
    });

    it('evaluates minimums from the college config', async () => {
      registrations.count.mockResolvedValue(3);
      claims.find.mockResolvedValue([claim('mooc', DisputeStatus.APPROVED, D)]);
      const result = await service.getMyPoints('u1');
      expect(result.confirmed.minimums_met).toEqual({
        institute: true,
        department: true,
        total: false,
      });
      expect(result.total_required).toBe(20);
    });
  });

  describe('generateReport', () => {
    it('produces a Word document named after the student', async () => {
      users.findOne.mockResolvedValue({
        id: 'u1',
        name: 'Asha K',
        roll_number: 'B22001CS',
        programme: null,
        department: 'CS',
        batch_year: 2022,
      });
      registrations.count.mockResolvedValue(1);
      claims.find.mockResolvedValue([
        claim('mooc', DisputeStatus.PENDING, D),
        claim('volunteer', DisputeStatus.REJECTED),
      ]);

      const { buffer, filename } = await service.generateReport('u1');

      expect(filename).toBe('Activity_Points_Asha_K_B22001CS.docx');
      // .docx files are zip archives.
      expect(buffer.subarray(0, 2).toString()).toBe('PK');
    });
  });
});
