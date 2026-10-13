import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SeedController } from './seed.controller';
import { SeedService } from './seed.service';

describe('SeedController', () => {
  let controller: SeedController;
  let seed: { run: jest.Mock };
  const originalEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    seed = { run: jest.fn().mockResolvedValue({ message: 'ok' }) };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SeedController],
      providers: [
        { provide: SeedService, useValue: seed },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('right-secret') },
        },
      ],
    }).compile();

    controller = module.get(SeedController);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('runs in development with the right secret', async () => {
    process.env.NODE_ENV = 'development';
    await controller.seed('right-secret');
    expect(seed.run).toHaveBeenCalled();
  });

  it('rejects a wrong secret', () => {
    process.env.NODE_ENV = 'development';
    expect(() => controller.seed('wrong')).toThrow('Invalid seed secret');
  });

  it.each(['production', undefined])(
    'is unavailable when NODE_ENV is %s',
    (env) => {
      if (env) process.env.NODE_ENV = env;
      else delete process.env.NODE_ENV;
      expect(() => controller.seed('right-secret')).toThrow(
        'only available in development mode',
      );
      expect(seed.run).not.toHaveBeenCalled();
    },
  );
});
