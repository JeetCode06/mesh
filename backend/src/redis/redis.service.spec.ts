import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service';

jest.mock('ioredis', () => {
  const mockRedis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    setex: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
    on: jest.fn().mockReturnThis(),
    quit: jest.fn().mockResolvedValue('OK'),
  };
  return jest.fn(() => mockRedis);
});

describe('RedisService', () => {
  let service: RedisService;
  let mockRedis: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn((key: string, defaultValue?: any) => {
        const config: any = {
          REDIS_HOST: 'localhost',
          REDIS_PORT: 6379,
        };
        return config[key] || defaultValue;
      }),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RedisService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<RedisService>(RedisService);
    service.onModuleInit();

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Redis = require('ioredis');
    mockRedis = Redis.mock.results[Redis.mock.results.length - 1].value;
  });

  describe('get', () => {
    it('should get value from redis', async () => {
      mockRedis.get.mockResolvedValueOnce('test-value');

      const result = await service.get('test-key');

      expect(result).toBe('test-value');
      expect(mockRedis.get).toHaveBeenCalledWith('test-key');
    });
  });

  describe('set', () => {
    it('should set value in redis', async () => {
      mockRedis.set.mockResolvedValueOnce('OK');
      mockRedis.setex.mockResolvedValueOnce('OK');

      await service.set('test-key', 'test-value', 3600);

      expect(mockRedis.setex).toHaveBeenCalledWith(
        'test-key',
        3600,
        'test-value',
      );
    });
  });

  describe('del', () => {
    it('should delete from redis', async () => {
      mockRedis.del.mockResolvedValueOnce(1);

      await service.del('test-key');

      expect(mockRedis.del).toHaveBeenCalledWith('test-key');
    });
  });

  afterEach(async () => {
    mockRedis.quit.mockResolvedValueOnce('OK');
    await service.onModuleDestroy();
  });
});
