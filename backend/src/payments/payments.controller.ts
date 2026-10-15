import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request as ExpressRequest } from 'express';
import { PaymentsService } from './payments.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RazorpayIpGuard } from '../common/guards/razorpay-ip.guard';
import { CreateOrderDto, VerifyCheckoutDto } from './dto/razorpay.dto';

interface RequestWithRawBody extends ExpressRequest {
  rawBody?: Buffer;
}

/** Razorpay payments. Direct UPI payments to a club live in registrations. */
@ApiTags('Payments')
@Controller('payments/razorpay')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('order')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'A Razorpay order to pay for my registration' })
  createOrder(@Body() dto: CreateOrderDto, @Request() req: ExpressRequest) {
    return this.paymentsService.createOrder(dto.registrationId, req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Confirm a payment Razorpay Checkout reported' })
  verify(@Body() dto: VerifyCheckoutDto, @Request() req: ExpressRequest) {
    return this.paymentsService.verifyCheckout(req.user!.id, dto);
  }

  // Razorpay signs webhooks rather than sending a JWT. The IP guard runs
  // first when RAZORPAY_WEBHOOK_IPS is set.
  @Post('webhook')
  @UseGuards(RazorpayIpGuard)
  @ApiOperation({ summary: 'Razorpay webhook (signed)' })
  async webhook(
    @Headers('x-razorpay-signature') signature: string,
    @Request() req: RequestWithRawBody,
  ) {
    // The signature covers the exact bytes Razorpay sent.
    const rawBody = req.rawBody?.toString() ?? '';
    if (!signature || !this.paymentsService.verifyWebhook(rawBody, signature)) {
      throw new BadRequestException('Invalid webhook signature.');
    }
    const body = req.body as Record<string, unknown>;
    if (typeof body.event !== 'string') {
      throw new BadRequestException('Invalid webhook payload');
    }
    return this.paymentsService.handleWebhookEvent(body);
  }

  @Post('refund/:transactionId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Refund a payment (club leads and treasurers)' })
  refund(
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
    @Request() req: ExpressRequest,
  ) {
    return this.paymentsService.refund(transactionId, req.user!.id);
  }
}
