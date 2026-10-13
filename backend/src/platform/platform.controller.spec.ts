import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

describe('PlatformController', () => {
  let controller: PlatformController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockService = {
      getAllColleges: jest.fn().mockResolvedValue([]),
      getAnalytics: jest.fn().mockResolvedValue({}),
      onboard: jest.fn().mockResolvedValue({ id: 'college-1' }),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('jwt-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1' }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PlatformController],
      providers: [
        { provide: PlatformService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    controller = module.get<PlatformController>(PlatformController);
  });

  describe('getAllColleges', () => {
    it('should get all colleges', async () => {
      const result = await controller.getAllColleges();
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('getAnalytics', () => {
    it('should get platform analytics', async () => {
      const result = await controller.getAnalytics();
      expect(result).toBeDefined();
    });
  });

  describe('onboard', () => {
    it('should onboard college', async () => {
      const onboardDto = { name: 'New College', domain: 'college.edu' };
      const result = await controller.onboard(onboardDto);
      expect(result).toBeDefined();
    });
  });
});
