import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { SeriesController } from './series.controller';
import { SeriesService } from './series.service';
import { FeatureFlagService } from '../billing/feature-flag.service';

describe('SeriesController', () => {
  let controller: SeriesController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;
  let mockFeatureFlagService: any;
  let mockReflector: any;

  beforeEach(async () => {
    mockService = {
      createSeries: jest.fn().mockResolvedValue({ id: 'ser-1' }),
      getMySeriesRegistrations: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue({ id: 'ser-1' }),
      registerForSeries: jest.fn().mockResolvedValue({ id: 'ser-1' }),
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
      controllers: [SeriesController],
      providers: [
        { provide: SeriesService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: FeatureFlagService, useValue: mockFeatureFlagService },
        { provide: Reflector, useValue: mockReflector },
      ],
    }).compile();

    controller = module.get<SeriesController>(SeriesController);
  });

  describe('createSeries', () => {
    it('should create series', async () => {
      const createDto = { name: 'Monthly Meetup', club_id: 'club-1' };
      const result = await controller.createSeries(createDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getMyRegistrations', () => {
    it('should get user series registrations', async () => {
      const result = await controller.getMyRegistrations(
        { user: { id: 'user-1' } },
        '1',
        '20',
      );
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('findOne', () => {
    it('should find series', async () => {
      const result = await controller.findOne('ser-1');
      expect(result).toBeDefined();
    });
  });

  describe('register', () => {
    it('should register for series', async () => {
      const result = await controller.register('ser-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });
});
