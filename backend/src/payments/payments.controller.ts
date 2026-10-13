import {
  Controller,
  Post,
  Get,
  Headers,
  Body,
  BadRequestException,
  Request,
  UseGuards,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import type { Request as ExpressRequest } from 'express';
import { PaymentsService } from './payments.service';
import { UPIService } from './upi.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RazorpayIpGuard } from '../common/guards/razorpay-ip.guard';
import { InitiateUPIPaymentDto, ConfirmUPIPaymentDto } from './dto/upi.dto';

interface RequestWithRawBody extends ExpressRequest {
  rawBody?: Buffer;
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly upiService: UPIService,
  ) {}

  // S.6: 5 per minute per IP — prevents automated payment initiation loops.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('initiate')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  initiatePayment(
    @Body('registrationId', ParseUUIDPipe) registrationId: string,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.paymentsService.initiatePayment(registrationId, req.user!.id);
  }

  // S.7: RazorpayIpGuard runs first — rejects non-Razorpay source IPs before
  // HMAC computation is attempted. Configure RAZORPAY_WEBHOOK_IPS in .env.
  // No JWT guard — Razorpay doesn't authenticate with a JWT.
  @Post('webhook')
  @UseGuards(RazorpayIpGuard)
  async handleWebhook(
    @Headers('x-razorpay-signature') signature: string,
    @Request() req: RequestWithRawBody,
  ): Promise<unknown> {
    // rawBody is the raw request bytes attached by RawBodyMiddleware.
    // HMAC must be computed over the original bytes — not the re-serialised JSON.
    const rawBody = req.rawBody?.toString() ?? '';

    if (!signature || !this.paymentsService.verifyWebhook(rawBody, signature)) {
      throw new BadRequestException('Invalid webhook signature.');
    }

    // validate webhook payload structure
    const body = req.body as Record<string, unknown>;
    if (!body.event || typeof body.event !== 'string') {
      throw new BadRequestException(
        'Invalid webhook payload: missing event type',
      );
    }
    if (!body.created_at || typeof body.created_at !== 'number') {
      throw new BadRequestException(
        'Invalid webhook payload: missing created_at',
      );
    }

    return this.paymentsService.handleWebhookEvent(body);
  }

  // req.user.id passed so service enforces ownership.
  @Post('refund/:transactionId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  refund(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.paymentsService.refund(transactionId, req.user!.id);
  }

  // UPI manual-confirm payment flow
  // S.8: 10 per minute per user — prevents spam of payment initiation
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('upi/initiate')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  initiateUPIPayment(
    @Body() dto: InitiateUPIPaymentDto,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.upiService.initiateUPIPayment(dto.registrationId, req.user!.id);
  }

  // S.9: 5 per minute per user — prevents confirmation spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('upi/confirm')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  confirmUPIPayment(
    @Body() dto: ConfirmUPIPaymentDto,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.upiService.confirmUPIPayment(dto.transactionId, req.user!.id);
  }

  @Get('upi/status/:transactionId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  checkUPIStatus(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.upiService.checkPaymentStatus(transactionId, req.user!.id);
  }
}
