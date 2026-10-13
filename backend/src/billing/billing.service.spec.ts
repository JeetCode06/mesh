import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bull';
import { ConfigService } from '@nestjs/config';
import { BillingService } from './billing.service';
import { CollegeSubscription } from './entities/college-subscription.entity';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import { CollegeFeature } from './entities/college-feature.entity';
import { FeatureFlagService } from './feature-flag.service';
import { UsageLimitsService } from './usage-limits.service';

describe('BillingService', () => {
  let service: BillingService;
  let mockSubscriptionRepo: any;
  let mockPlanRepo: any;
  let mockFeatureFlagService: any;
  let mockUsageLimitsService: any;

  beforeEach(async () => {
    mockSubscriptionRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
    };

    mockPlanRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
    };

    const mockFeatureRepo = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(),
    };

    mockFeatureFlagService = {
      isEnabled: jest.fn().mockResolvedValue(true),
      getActiveSubscription: jest.fn(),
      getActivePlanName: jest.fn(),
      invalidateCache: jest.fn(),
    };

    mockUsageLimitsService = {
      checkLimit: jest.fn().mockResolvedValue(true),
      checkEventLimit: jest.fn().mockResolvedValue(10),
      getStorageUsed: jest.fn().mockResolvedValue({ estimatedMb: 50 }),
      incrementUsage: jest.fn(),
    };

    const mockConfigService = {
      get: jest.fn().mockReturnValue(null),
    };

    const mockEmailQueue = {
      add: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingService,
        {
          provide: getRepositoryToken(CollegeSubscription),
          useValue: mockSubscriptionRepo,
        },
        {
          provide: getRepositoryToken(SubscriptionPlan),
          useValue: mockPlanRepo,
        },
        {
          provide: getRepositoryToken(CollegeFeature),
          useValue: mockFeatureRepo,
        },
        {
          provide: FeatureFlagService,
          useValue: mockFeatureFlagService,
        },
        {
          provide: UsageLimitsService,
          useValue: mockUsageLimitsService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: getQueueToken('emails'),
          useValue: mockEmailQueue,
        },
      ],
    }).compile();

    service = module.get<BillingService>(BillingService);
  });

  describe('getActivePlanName', () => {
    it('should return active plan name for college', async () => {
      const collegeId = 'college-1';
      mockFeatureFlagService.getActivePlanName.mockResolvedValue('ENTERPRISE');

      const result = await service.getActivePlanName(collegeId);

      expect(result).toBe('ENTERPRISE');
    });

    it('should return null if no active plan', async () => {
      const collegeId = 'college-1';
      mockFeatureFlagService.getActivePlanName.mockResolvedValue(null);

      const result = await service.getActivePlanName(collegeId);

      expect(result).toBeNull();
    });
  });

  describe('getBillingStatus', () => {
    it('should return billing status for college', async () => {
      const collegeId = 'college-1';

      mockFeatureFlagService.getActiveSubscription.mockResolvedValue({
        id: 'sub-1',
        collegeId,
        status: 'ACTIVE',
        plan: {
          name: 'ENTERPRISE',
          priceInrMonthly: 5000,
          maxStudents: 1000,
          features: ['ADVANCED'],
        },
        periodStart: new Date(),
        periodEnd: new Date(),
        trialEndsAt: null,
        razorpaySubscriptionId: 'razorpay-sub-1',
      });

      mockUsageLimitsService.checkEventLimit.mockResolvedValue(10);
      mockUsageLimitsService.getStorageUsed.mockResolvedValue({
        estimatedMb: 50,
      });

      const result = await service.getBillingStatus(collegeId);

      expect(result).toHaveProperty('status');
      expect(result.status).toBe('ACTIVE');
    });
  });

  describe('startTrial', () => {
    it('should start trial for college', async () => {
      const collegeId = 'college-1';

      mockSubscriptionRepo.findOne.mockResolvedValue(null);
      mockPlanRepo.findOne.mockResolvedValue({
        id: 'plan-1',
        name: 'TRIAL',
        isActive: true,
      });
      mockSubscriptionRepo.create.mockReturnValue({
        collegeId,
        planId: 'plan-1',
        status: 'TRIAL',
      });
      mockSubscriptionRepo.save.mockResolvedValue({
        id: 'sub-1',
        collegeId,
        status: 'TRIAL',
      });

      const result = await service.startTrial(
        collegeId,
        'admin@college.edu',
        'Test College',
      );

      expect(result).toHaveProperty('id');
      expect(result.status).toBe('TRIAL');
    });
  });
});
