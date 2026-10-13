import { UserRole } from '../users/entities/user.entity';
import { ForbiddenException } from '@nestjs/common';
import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
  Headers,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request as ExpressRequest } from 'express';
import { BillingService } from './billing.service';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { RazorpayIpGuard } from '../common/guards/razorpay-ip.guard';
import { PlanFeature } from '../common/enums/plan-feature.enum';
import { verifyRazorpaySignature } from '../common/utils/razorpay-webhook.util';
import { IsBoolean, IsEmail, IsEnum, IsString, IsUUID } from 'class-validator';

interface RequestWithRawBody extends ExpressRequest {
  rawBody?: Buffer;
}

class UpgradePlanDto {
  @IsString()
  planName: string;

  // Admin email is required so Razorpay can send the payment link notification.
  @IsEmail()
  adminEmail: string;
}

class SetFeatureOverrideDto {
  @IsUUID()
  collegeId: string;

  @IsEnum(PlanFeature)
  feature: PlanFeature;

  @IsBoolean()
  enabled: boolean;
}

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('admin/billing')
export class BillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly configService: ConfigService,
  ) {}

  /** College admin â€” view their own plan, usage, and billing status. */
  @Get()
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Get current plan, usage, and billing details' })
  getBillingStatus(@Request() req: ExpressRequest): Promise<unknown> {
    const collegeId = req.user!.collegeId;
    if (!collegeId)
      return Promise.resolve({
        message: 'No college associated with this account.',
      });
    return this.billingService.getBillingStatus(collegeId);
  }

  /**
   * College admin â€” initiate an upgrade to a paid plan.
   * Returns a Razorpay short_url for the admin to complete payment.
   * The subscription activates when Razorpay fires subscription.activated
   * on the /admin/billing/webhook route below.
   */
  @Post('upgrade')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Initiate upgrade to a paid plan â€” returns Razorpay payment link',
  })
  initiateUpgrade(
    @Request() req: ExpressRequest,
    @Body() dto: UpgradePlanDto,
  ): Promise<unknown> {
    return this.billingService.initiateUpgrade(
      req.user!.collegeId!,
      dto.planName,
      dto.adminEmail,
    );
  }

  /** SUPERADMIN only â€” set a per-college feature flag override. */
  @Patch('feature-override')
  @UseGuards(AuthGuard('jwt'), SuperAdminGuard)
  @ApiOperation({
    summary: 'Set per-college feature flag override (SUPERADMIN only)',
  })
  setFeatureOverride(@Body() dto: SetFeatureOverrideDto): Promise<unknown> {
    return this.billingService.setFeatureOverride(
      dto.collegeId,
      dto.feature,
      dto.enabled,
    );
  }

  /**
   * Razorpay subscription lifecycle webhook.
   *
   * Register this URL in the Razorpay dashboard under:
   *   Settings â†’ Webhooks â†’ Add New Webhook
   *   URL: https://your-domain.com/api/v1/admin/billing/webhook
   *   Events to subscribe:
   *     subscription.activated
   *     subscription.charged
   *     subscription.halted
   *     subscription.cancelled
   *     subscription.pending
   *
   * Security:
   *   - RazorpayIpGuard rejects non-Razorpay source IPs (configure RAZORPAY_WEBHOOK_IPS)
   *   - HMAC-SHA256 signature verified against RAZORPAY_WEBHOOK_SECRET before processing
   *   - Raw body used for HMAC (attached by RawBodyMiddleware â€” same middleware as /payments/webhook)
   *
   * Note: This endpoint is NOT JWT-protected â€” Razorpay calls it directly.
   */
  @Post('webhook')
  @UseGuards(RazorpayIpGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Razorpay subscription lifecycle webhook (not JWT-protected)',
  })
  async handleSubscriptionWebhook(
    @Headers('x-razorpay-signature') signature: string,
    @Request() req: RequestWithRawBody,
  ): Promise<unknown> {
    const rawBody = req.rawBody?.toString() ?? '';

    const webhookSecret = this.configService.get<string>(
      'RAZORPAY_WEBHOOK_SECRET',
    );
    if (!webhookSecret) {
      throw new BadRequestException('Webhook secret not configured.');
    }

    if (
      !signature ||
      !verifyRazorpaySignature(rawBody, signature, webhookSecret)
    ) {
      throw new BadRequestException('Invalid webhook signature.');
    }

    return this.billingService.handleSubscriptionEvent(
      req.body as Record<string, unknown>,
    );
  }
}
