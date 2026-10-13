import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { PlatformService } from './platform.service';
import { CollegesService } from '../colleges/colleges.service';
import { UsersService } from '../users/users.service';
import { BillingService } from '../billing/billing.service';
import { AuthService } from '../auth/auth.service';
import { SystemConfigService } from '../system-config/system-config.service';

describe('PlatformService', () => {
  let service: PlatformService;
  let mockCollegesService: any;
  let mockUsersService: any;
  let mockBillingService: any;
  let mockAuthService: any;
  let mockSystemConfigService: any;
  let mockDataSource: any;

  beforeEach(async () => {
    mockCollegesService = {
      findAll: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
    };

    mockUsersService = {
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };

    mockBillingService = {
      getAnalytics: jest.fn().mockResolvedValue({ total_revenue: 0 }),
    };

    mockAuthService = {
      onboard: jest.fn().mockResolvedValue({}),
    };

    mockSystemConfigService = {
      getAllConfigs: jest.fn().mockResolvedValue({ maintenance_mode: 'false' }),
      set: jest.fn().mockResolvedValue(undefined),
    };

    mockDataSource = {
      query: jest.fn().mockResolvedValue([{ count: '0' }]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlatformService,
        { provide: CollegesService, useValue: mockCollegesService },
        { provide: UsersService, useValue: mockUsersService },
        { provide: BillingService, useValue: mockBillingService },
        { provide: SystemConfigService, useValue: mockSystemConfigService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: getDataSourceToken(), useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<PlatformService>(PlatformService);
  });

  describe('getPlatformConfig', () => {
    it('delegates to SystemConfigService.getAllConfigs', async () => {
      const result = await service.getPlatformConfig();

      expect(mockSystemConfigService.getAllConfigs).toHaveBeenCalled();
      expect(result).toEqual({ maintenance_mode: 'false' });
    });
  });

  describe('updatePlatformConfig', () => {
    it('upserts each key via SystemConfigService.set and returns the refreshed config', async () => {
      mockSystemConfigService.getAllConfigs.mockResolvedValue({
        maintenance_mode: 'true',
      });

      const result = await service.updatePlatformConfig({
        maintenance_mode: true,
      });

      expect(mockSystemConfigService.set).toHaveBeenCalledWith(
        'maintenance_mode',
        'true',
      );
      expect(result).toEqual({ maintenance_mode: 'true' });
    });
  });

  describe('getMetrics', () => {
    it('returns parsed platform-wide counters', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([{ count: '5' }]) // colleges
        .mockResolvedValueOnce([{ count: '120' }]) // users
        .mockResolvedValueOnce([{ count: '40' }]); // events

      const result = await service.getMetrics();

      expect(result).toEqual({
        total_colleges: 5,
        total_users: 120,
        total_events: 40,
      });
    });
  });

  describe('getAnalytics', () => {
    it('returns parsed totals, revenue, and subscription breakdowns', async () => {
      mockDataSource.query
        .mockResolvedValueOnce([{ count: '5' }]) // colleges
        .mockResolvedValueOnce([{ count: '120' }]) // users
        .mockResolvedValueOnce([{ count: '40' }]) // events
        .mockResolvedValueOnce([{ count: '30' }]) // confirmed registrations
        .mockResolvedValueOnce([{ total: '15000.50' }]) // revenue
        .mockResolvedValueOnce([{ status: 'ACTIVE', count: '4' }]) // by status
        .mockResolvedValueOnce([{ name: 'GROWTH', count: '4' }]); // by plan

      const result = await service.getAnalytics();

      expect(result).toEqual({
        total_colleges: 5,
        total_users: 120,
        total_events: 40,
        total_confirmed_registrations: 30,
        total_revenue_inr: 15000.5,
        subscriptions_by_status: { ACTIVE: 4 },
        subscriptions_by_plan: { GROWTH: 4 },
      });
    });
  });
});
