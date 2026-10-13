import { Test, TestingModule } from '@nestjs/testing';
import { SystemConfigController } from './system-config.controller';
import { SystemConfigService } from './system-config.service';
import { OperatorsService } from '../operators/operators.service';

describe('SystemConfigController', () => {
  let controller: SystemConfigController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      getConfig: jest.fn().mockReturnValue('value'),
      setConfig: jest.fn(),
      getAllConfigs: jest.fn().mockReturnValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SystemConfigController],
      providers: [
        { provide: SystemConfigService, useValue: mockService },
        { provide: OperatorsService, useValue: { isOperator: () => true } },
      ],
    }).compile();

    controller = module.get<SystemConfigController>(SystemConfigController);
  });

  describe('getConfig', () => {
    it('should get config value', async () => {
      const result = controller.getConfig('TEST_KEY', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('setConfig', () => {
    it('should set config value', async () => {
      const configDto = { key: 'TEST_KEY', value: 'test-value' };
      controller.setConfig(configDto, { user: { id: 'user-1' } });
      expect(mockService.setConfig).toHaveBeenCalled();
    });
  });

  describe('getAllConfigs', () => {
    it('should get all configs', async () => {
      const result = controller.getAllConfigs({ user: { id: 'user-1' } });
      expect(result).toBeDefined();
    });
  });
});
