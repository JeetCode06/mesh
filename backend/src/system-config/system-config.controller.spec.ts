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

  it('reads one setting', async () => {
    await expect(controller.getConfig('TEST_KEY')).resolves.toBe('value');
    expect(mockService.getConfig).toHaveBeenCalledWith('TEST_KEY');
  });

  it('writes a setting', async () => {
    await controller.setConfig({ key: 'test_key', value: 'test-value' });
    expect(mockService.setConfig).toHaveBeenCalledWith(
      'test_key',
      'test-value',
    );
  });

  it('reads all settings', async () => {
    await expect(controller.getAllConfigs()).resolves.toEqual({});
  });
});
