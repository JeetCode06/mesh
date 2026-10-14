import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { RegistrationsService } from './registrations.service';
import { CreateRegistrationDto } from './dto/create-registration.dto';
import { SubmitUtrDto } from './dto/submit-utr.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Registrations')
@ApiBearerAuth()
@Controller('registrations')
@UseGuards(JwtAuthGuard)
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  // rate limit registration creation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  create(@Body() dto: CreateRegistrationDto, @Req() req: Request) {
    return this.registrationsService.create(dto, req.user!.id);
  }

  /** How to pay this ticket over UPI, and where the payment stands. */
  @Get(':id/payment')
  getPayment(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.registrationsService.getPayment(id, req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/utr')
  submitUtr(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitUtrDto,
    @Req() req: Request,
  ) {
    return this.registrationsService.submitUtr(id, req.user!.id, dto.utr);
  }

  // paginated
  @Get('my-tickets')
  getMyTickets(
    @Req() req: Request,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    // cap tickets list limit to prevent timeout attacks
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    const safeLimit = Math.min(Math.max(1, parsedLimit), 500);

    return this.registrationsService.findMyTickets(
      req.user!.id,
      Number(page) || 1,
      safeLimit,
    );
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.registrationsService.findTicket(id, req.user!.id);
  }

  @Get(':id/qr')
  getQrCode(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.registrationsService.getQrCode(id, req.user!.id);
  }

  // rate limit registration cancellation to prevent spam
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Delete(':id')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.registrationsService.remove(id, req.user!.id);
  }
}
