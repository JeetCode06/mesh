import { Controller, Get, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CertificatesService } from './certificates.service';

/** Public: anyone holding a certificate code can check it, signed in or not. */
@ApiTags('Certificates')
@Controller('certificates/verify')
export class CertificateVerifyController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get(':code')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Check a certificate code' })
  verify(@Param('code') code: string) {
    return this.certificates.verify(code.slice(0, 32));
  }
}
