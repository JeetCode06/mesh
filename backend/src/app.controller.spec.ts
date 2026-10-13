import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { SystemConfigService } from './system-config/system-config.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: SystemConfigService,
          useValue: {
            isMaintenanceMode: jest.fn().mockReturnValue(false),
            getMinAppVersion: jest.fn().mockReturnValue('1.0.0'),
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should be defined', () => {
    expect(appController).toBeDefined();
  });

  it('GET / — returns Mesh API string', () => {
    expect(appController.getHello()).toBe('Mesh API');
  });
});
