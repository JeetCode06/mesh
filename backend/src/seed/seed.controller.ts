import {
  Controller,
  Get,
  Headers,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { SeedService } from './seed.service';

@ApiTags('Seed (Dev Only)')
@Controller('seed')
export class SeedController {
  constructor(
    private readonly seedService: SeedService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  seed(@Headers('x-seed-secret') secret: string) {
    // only allow in development mode. If NODE_ENV unset, deny by default.
    // Defence-in-depth on top of the app.module.ts NODE_ENV conditional import.
    if (process.env.NODE_ENV !== 'development') {
      throw new ForbiddenException(
        'Seed endpoint is only available in development mode',
      );
    }

    const expectedSecret = this.configService.get<string>('SEED_SECRET');
    if (!expectedSecret || secret !== expectedSecret) {
      throw new UnauthorizedException('Invalid seed secret');
    }
    return this.seedService.run();
  }
}
