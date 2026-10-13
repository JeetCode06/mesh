import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ScanService } from './scan.service';
import { ScanDto } from './dto/scan.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Scan')
@ApiBearerAuth()
@Controller('scan')
export class ScanController {
  constructor(private readonly scanService: ScanService) {}

  // rate limit QR code scanning to prevent brute force attacks
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post()
  @UseGuards(JwtAuthGuard)
  scan(@Body() scanDto: ScanDto, @Req() req: Request) {
    // FIX: was req.user!.userId — JWT strategy returns id, not userId
    return this.scanService.scan(scanDto.qr_hash, req.user!.id);
  }

  /** Manual check-in from the registrants list, when a QR will not scan. */
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post('registrations/:registrationId')
  @UseGuards(JwtAuthGuard)
  checkInManually(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Req() req: Request,
  ) {
    return this.scanService.checkInManually(registrationId, req.user!.id);
  }
}
