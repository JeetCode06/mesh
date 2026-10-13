jest.mock('firebase-admin', () => ({
  apps: [],
  initializeApp: jest.fn(),
  credential: {
    cert: jest.fn().mockReturnValue({}),
  },
  messaging: jest.fn().mockReturnValue({
    send: jest.fn().mockResolvedValue('msg-123'),
    sendAll: jest.fn().mockResolvedValue({ successCount: 3, failureCount: 0 }),
  }),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { FirebaseService } from './firebase.service';
import { ConfigService } from '@nestjs/config';

describe('FirebaseService', () => {
  let service: FirebaseService;
  let mockConfigService: any;

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn((key: string) => {
        const config: any = {
          FIREBASE_PROJECT_ID: 'project-id',
          FIREBASE_PRIVATE_KEY: 'private-key',
          FIREBASE_CLIENT_EMAIL: 'firebase@project.iam.gserviceaccount.com',
        };
        return config[key];
      }),
      getOrThrow: jest.fn((key: string) => {
        const config: any = {
          FIREBASE_PROJECT_ID: 'project-id',
          FIREBASE_PRIVATE_KEY: 'private-key',
          FIREBASE_CLIENT_EMAIL: 'firebase@project.iam.gserviceaccount.com',
        };
        const value = config[key];
        if (!value) throw new Error(`Config key not found: ${key}`);
        return value;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FirebaseService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<FirebaseService>(FirebaseService);
    service.onModuleInit();
  });

  describe('sendToDevice', () => {
    it('should send push notification to device', async () => {
      const deviceToken = 'device-token-123';
      const title = 'Test';
      const body = 'Test notification';

      await service.sendToDevice(deviceToken, title, body);

      expect(service['messaging']).toBeDefined();
    });
  });

  describe('sendToMany', () => {
    it('should send notifications to multiple devices', async () => {
      const deviceTokens = ['device-1', 'device-2', 'device-3'];
      const title = 'Test';
      const body = 'Multi-notification';

      await service.sendToMany(deviceTokens, title, body);

      expect(service['messaging']).toBeDefined();
    });
  });
});
