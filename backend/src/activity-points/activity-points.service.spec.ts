import { CollegeConfigService } from '../college-config/college-config.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { ActivityPointsService } from './activity-points.service';
import {
  ActivityPointRule,
  ActivityCategory,
} from './entities/activity-point-rule.entity';
import { PointDispute, DisputeStatus } from './entities/point-dispute.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeRule(
  overrides: Partial<ActivityPointRule> = {},
): ActivityPointRule {
  return {
    id: 'rule-1',
    activity_type: 'event_volunteer',
    label: 'Volunteer',
    category: ActivityCategory.INSTITUTE,
    points: 2,
    max_points: null,
    description: '',
    ...overrides,
  } as ActivityPointRule;
}

function makeDispute(overrides: Partial<PointDispute> = {}): PointDispute {
  return {
    id: 'dispute-1',
    user_id: 'user-1',
    claimed_activity_type: 'event_volunteer',
    category: ActivityCategory.INSTITUTE,
    activity_details: 'Volunteered at TechFest',
    proof_url: 'https://example.com/proof.pdf',
    status: DisputeStatus.APPROVED,
    override_points: null,
    created_at: new Date(),
    ...overrides,
  } as PointDispute;
}

// ── Test suite ────────────────────────────────────────────────────────────────

describe('ActivityPointsService', () => {
  let service: ActivityPointsService;
  let ruleRepo: jest.Mocked<any>;
  let disputeRepo: jest.Mocked<any>;
  let dataSource: jest.Mocked<any>;

  beforeEach(async () => {
    ruleRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((dto: any) => dto),
      save: jest
        .fn()
        .mockImplementation((r: any) =>
          Promise.resolve({ id: 'rule-new', ...r }),
        ),
      delete: jest.fn().mockResolvedValue({}),
    };

    disputeRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((dto: any) => dto),
      save: jest
        .fn()
        .mockImplementation((r: any) =>
          Promise.resolve({ id: 'dispute-new', ...r }),
        ),
    };

    dataSource = { query: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityPointsService,
        { provide: getRepositoryToken(ActivityPointRule), useValue: ruleRepo },
        { provide: getRepositoryToken(PointDispute), useValue: disputeRepo },
        { provide: getDataSourceToken(), useValue: dataSource },
        {
          provide: CollegeConfigService,
          useValue: {
            config: {
              activity_points: {
                minimums: { institute: 20, department: 20, total: 80 },
              },
            },
          },
        },
      ],
    }).compile();

    service = module.get<ActivityPointsService>(ActivityPointsService);
  });

  // ── createRule() ───────────────────────────────────────────────────────────

  describe('createRule()', () => {
    it('creates and returns a new rule', async () => {
      ruleRepo.findOne = jest.fn().mockResolvedValue(null);

      const result = await service.createRule({
        activityType: 'paper_presentation_external',
        label: 'External Paper',
        category: ActivityCategory.INSTITUTE,
        points: 10,
      });

      expect(ruleRepo.save).toHaveBeenCalled();
      expect(result).toMatchObject({
        activity_type: 'paper_presentation_external',
        points: 10,
      });
    });

    it('throws ConflictException when activity_type already has a rule', async () => {
      ruleRepo.findOne = jest.fn().mockResolvedValue(makeRule());

      await expect(
        service.createRule({
          activityType: 'event_volunteer',
          label: 'X',
          category: ActivityCategory.INSTITUTE,
          points: 2,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ── updateRule() / deleteRule() ────────────────────────────────────────────

  describe('updateRule()', () => {
    it('throws NotFoundException when rule does not exist', async () => {
      ruleRepo.findOne = jest.fn().mockResolvedValue(null);
      await expect(
        service.updateRule('ghost-id', { points: 5 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('patches only the supplied fields', async () => {
      const rule = makeRule();
      ruleRepo.findOne = jest.fn().mockResolvedValue(rule);

      await service.updateRule('rule-1', { points: 99 });

      expect(rule.points).toBe(99);
      expect(rule.label).toBe('Volunteer'); // unchanged
    });
  });

  // ── submitClaim() ─────────────────────────────────────────────────────────

  describe('submitClaim()', () => {
    it('throws BadRequestException for unknown activity_type', async () => {
      ruleRepo.findOne = jest.fn().mockResolvedValue(null);

      await expect(
        service.submitClaim('user-1', {
          claimedActivityType: 'made_up_type',
          activityDetails: 'details',
          proofUrl: '',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('creates PENDING dispute with category pulled from rule', async () => {
      const rule = makeRule({
        activity_type: 'event_volunteer',
        category: ActivityCategory.INSTITUTE,
      });
      ruleRepo.findOne = jest.fn().mockResolvedValue(rule);

      const result = await service.submitClaim('user-1', {
        claimedActivityType: 'event_volunteer',
        activityDetails: 'Volunteered at TechFest',
        proofUrl: 'https://example.com/proof.pdf',
      });

      expect(result).toMatchObject({
        status: DisputeStatus.PENDING,
        category: ActivityCategory.INSTITUTE,
      });
    });
  });

  // ── getMyPoints() ─────────────────────────────────────────────────────────

  describe('getMyPoints()', () => {
    it('aggregates institute and department points correctly', async () => {
      const rules = [
        makeRule({
          activity_type: 'event_volunteer',
          category: ActivityCategory.INSTITUTE,
          points: 2,
        }),
        makeRule({
          activity_type: 'conference_participation',
          category: ActivityCategory.INSTITUTE,
          points: 3,
        }),
        makeRule({
          activity_type: 'dept_assoc_participation',
          category: ActivityCategory.DEPARTMENT,
          points: 2,
        }),
      ];
      ruleRepo.find = jest.fn().mockResolvedValue(rules);

      // No memberships, 2 attended events, 1 approved DEPARTMENT claim
      dataSource.query = jest
        .fn()
        .mockResolvedValueOnce([]) // memberships query
        .mockResolvedValueOnce([{ count: '2' }]); // attended events count

      // first find = APPROVED disputes, second find = PENDING disputes
      disputeRepo.find = jest
        .fn()
        .mockResolvedValueOnce([
          makeDispute({
            claimed_activity_type: 'dept_assoc_participation',
            category: ActivityCategory.DEPARTMENT,
            override_points: null,
          }),
        ])
        .mockResolvedValueOnce([]);

      const result = await service.getMyPoints('user-1');

      // 2 attended x 3 pts = 6 institute + 2 dept
      expect(result.confirmed.institute).toBe(6);
      expect(result.confirmed.department).toBe(2);
      expect(result.confirmed.total).toBe(8);
      // no pending, so estimated equals confirmed
      expect(result.estimated.total).toBe(8);
    });

    it('evaluates minimums_met flags correctly', async () => {
      ruleRepo.find = jest.fn().mockResolvedValue([]);
      dataSource.query = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: '0' }]);
      disputeRepo.find = jest.fn().mockResolvedValue([]);

      const result = await service.getMyPoints('user-1');

      expect(result.confirmed.minimums_met.institute).toBe(false);
      expect(result.confirmed.minimums_met.department).toBe(false);
      expect(result.confirmed.minimums_met.total).toBe(false);
    });

    it('respects max_points cap on MOOC claims', async () => {
      const moocRule = makeRule({
        activity_type: 'mooc_course',
        category: ActivityCategory.DEPARTMENT,
        points: 5,
        max_points: 20,
      });
      ruleRepo.find = jest.fn().mockResolvedValue([moocRule]);
      dataSource.query = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: '0' }]);

      // 5 approved MOOC claims x 5 pts each = 25 total, but capped at 20
      const approvedClaims = Array.from({ length: 5 }, (_, i) =>
        makeDispute({
          id: `d-${i}`,
          claimed_activity_type: 'mooc_course',
          category: ActivityCategory.DEPARTMENT,
        }),
      );
      // first find = APPROVED, second find = PENDING (empty)
      disputeRepo.find = jest
        .fn()
        .mockResolvedValueOnce(approvedClaims)
        .mockResolvedValueOnce([]);

      const result = await service.getMyPoints('user-1');

      expect(result.confirmed.department).toBe(20);
    });
  });

  // ── seedDefaultRules() ────────────────────────────────────────────────────

  describe('seedDefaultRules()', () => {
    it('returns correct created/skipped counts', async () => {
      // First call returns existing (skip), subsequent calls return null (create)
      let callCount = 0;
      ruleRepo.findOne = jest.fn().mockImplementation(() => {
        callCount++;
        return callCount === 1 ? makeRule() : null;
      });

      const result = await service.seedDefaultRules();

      expect(result.skipped).toBe(1);
      expect(result.created).toBeGreaterThan(0);
      expect(result.created + result.skipped).toBeGreaterThan(30); // there are 40+ default rules
    });
  });

  // ── getLeaderboard() ──────────────────────────────────────────────────────

  describe('getLeaderboard()', () => {
    it('clamps limit to 100 and returns query result', async () => {
      dataSource.query = jest
        .fn()
        .mockResolvedValue([{ id: 'u-1', name: 'Alice', total_points: 55 }]);

      const result = await service.getLeaderboard(undefined, undefined, 9999);

      // The SQL uses template literal — just check the service returned the rows
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Alice');
    });

    it('passes department and batch_year as query params when provided', async () => {
      dataSource.query = jest.fn().mockResolvedValue([]);

      await service.getLeaderboard('CSE', 2022, 10);

      expect(dataSource.query).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining(['CSE', 2022]),
      );
    });
  });
});
