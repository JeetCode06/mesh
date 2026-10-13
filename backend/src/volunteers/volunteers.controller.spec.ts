import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { VolunteersController } from './volunteers.controller';
import { VolunteersService } from './volunteers.service';
import { FeatureFlagService } from '../billing/feature-flag.service';

describe('VolunteersController', () => {
  let controller: VolunteersController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;
  let mockFeatureFlagService: any;
  let mockReflector: any;

  beforeEach(async () => {
    mockService = {
      createStation: jest.fn().mockResolvedValue({ id: 'vol-1' }),
      getStations: jest.fn().mockResolvedValue([]),
      assignVolunteer: jest.fn().mockResolvedValue({ id: 'vol-1' }),
      confirmAssignment: jest.fn().mockResolvedValue({}),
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
      controllers: [VolunteersController],
      providers: [
        { provide: VolunteersService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: FeatureFlagService, useValue: mockFeatureFlagService },
        { provide: Reflector, useValue: mockReflector },
      ],
    }).compile();

    controller = module.get<VolunteersController>(VolunteersController);
  });

  describe('createStation', () => {
    it('should create volunteer station', async () => {
      const createDto = { name: 'Entrance', capacity: 5 };
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.createStation('event-1', createDto, req);
      expect(result).toBeDefined();
    });
  });

  describe('getStations', () => {
    it('should get volunteer stations', async () => {
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.getStations('event-1', req, '1', '20');
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('assignVolunteer', () => {
    it('should assign volunteer', async () => {
      const assignDto = { user_id: 'user-2' };
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.assignVolunteer(
        'station-1',
        assignDto,
        req,
      );
      expect(result).toBeDefined();
    });
  });

  describe('confirmAssignment', () => {
    it('should confirm assignment', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.confirmAssignment('assignment-1', req);
      expect(result).toBeDefined();
    });
  });
});
