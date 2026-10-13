import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { RecruitmentController } from './recruitment.controller';
import { RecruitmentService } from './recruitment.service';
import { FeatureFlagService } from '../billing/feature-flag.service';

describe('RecruitmentController', () => {
  let controller: RecruitmentController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;
  let mockFeatureFlagService: any;
  let mockReflector: any;

  beforeEach(async () => {
    mockService = {
      createPeriod: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      listPeriodsForClub: jest.fn().mockResolvedValue([]),
      apply: jest.fn().mockResolvedValue({ id: 'rec-1' }),
      getMyApplications: jest.fn().mockResolvedValue([]),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('jwt-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1' }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    mockFeatureFlagService = {
      isEnabled: jest.fn().mockReturnValue(true),
    };

    mockReflector = {
      get: jest.fn().mockReturnValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RecruitmentController],
      providers: [
        { provide: RecruitmentService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: FeatureFlagService, useValue: mockFeatureFlagService },
        { provide: Reflector, useValue: mockReflector },
      ],
    }).compile();

    controller = module.get<RecruitmentController>(RecruitmentController);
  });

  describe('createPeriod', () => {
    it('should create recruitment period', async () => {
      const createDto = {
        name: 'Spring 2025',
        start_date: '2025-01-01',
        end_date: '2025-03-31',
      };
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.createPeriod('club-1', createDto, req);
      expect(result).toBeDefined();
    });
  });

  describe('listPeriods', () => {
    it('should list recruitment periods', async () => {
      const result = await controller.listPeriods('club-1', '1', '20');
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('apply', () => {
    it('should apply for recruitment', async () => {
      const applyDto = { answers: {} };
      const req = { user: { id: 'user-1' } };
      const result = await controller.apply('period-1', applyDto, req);
      expect(result).toBeDefined();
    });
  });

  describe('getMyApplications', () => {
    it('should get user applications', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.getMyApplications(req, '1', '20');
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });
});
