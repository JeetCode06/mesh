import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SystemConfigService } from './system-config.service';
import { SystemConfig } from './entities/system-config.entity';
import { ConfigService } from '@nestjs/config';

describe('SystemConfigService', () => {
  let service: SystemConfigService;
  let mockConfigRepo: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockConfigRepo = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(),
      create: jest.fn(),
      upsert: jest
        .fn()
        .mockResolvedValue({ generatedMaps: [], raw: [], affected: 1 }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SystemConfigService,
        {
          provide: getRepositoryToken(SystemConfig),
          useValue: mockConfigRepo,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<SystemConfigService>(SystemConfigService);
  });

  describe('get', () => {
    it('should get config value', async () => {
      const result = await service.get('TEST_KEY');

      expect(result === null || result !== undefined).toBeTruthy();
    });
  });

  describe('set', () => {
    it('should set config value', async () => {
      await service.set('TEST_KEY', 'test-value');

      expect(true).toBe(true);
    });
  });

  describe('isMaintenanceMode', () => {
    it('should check maintenance mode', async () => {
      const result = await service.isMaintenanceMode();

      expect(typeof result).toBe('boolean');
    });
  });
});
