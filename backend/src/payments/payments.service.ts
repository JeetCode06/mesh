import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';
import { WebhookEvent } from './entities/webhook-event.entity';
import { RegistrationsService } from '../registrations/registrations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AuditService } from '../audit/audit.service';
import { verifyRazorpaySignature } from '../common/utils/razorpay-webhook.util';

export interface PaymentOrderResult {
  order_id: string;
  amount: number | string;
  currency: string;
  key_id: string | undefined;
}

@Injectable()
export class PaymentsService {
  private readonly razorpay: Razorpay | null = null;
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(WebhookEvent)
    private readonly webhookEventRepo: Repository<WebhookEvent>,
    private readonly registrationsService: RegistrationsService,
    private readonly transactionsService: TransactionsService,
    private readonly auditService: AuditService,
  ) {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (keyId && keySecret) {
      this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      this.logger.log('Razorpay initialised');
    } else {
      this.logger.warn(
        'Razorpay credentials not configured — payments disabled. ' +
          'Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env to enable.',
      );
    }
  }

  async initiatePayment(
    registrationId: string,
    userId: string,
  ): Promise<PaymentOrderResult> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'Payments are not configured on this server.',
      );
    }

    const registration = await this.registrationsService.findOne(
      registrationId,
      userId,
    );
    const amount = Number(registration.event.price);

    // validate payment amount is reasonable to prevent accidental large charges
    if (amount <= 0) {
      throw new BadRequestException(
        'This event is free — no payment required.',
      );
    }
    if (amount > 1000000) {
      throw new BadRequestException(
        'Payment amount exceeds maximum allowed. Please contact support.',
      );
    }

    if (registration.razorpay_order_id) {
      this.logger.log(
        `Registration ${registrationId} already has order ${registration.razorpay_order_id} — returning existing order`,
      );

      try {
        const existingOrder = await this.razorpay.orders.fetch(
          registration.razorpay_order_id,
        );

        return {
          order_id: existingOrder.id,
          amount: existingOrder.amount,
          currency: existingOrder.currency,
          key_id: this.configService.get<string>('RAZORPAY_KEY_ID'),
        };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Could not fetch existing Razorpay order ${registration.razorpay_order_id}: ${msg}. Creating a new order.`,
        );
      }
    }

    const order = await this.createOrder(amount, registrationId);
    await this.registrationsService.linkOrderId(registrationId, order.id);

    return {
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: this.configService.get<string>('RAZORPAY_KEY_ID'),
    };
  }

  async createOrder(
    amount: number,
    registrationId?: string,
    currency = 'INR',
  ): Promise<{ id: string; amount: number | string; currency: string }> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'Payments are not configured on this server.',
      );
    }

    try {
      const receipt = registrationId
        ? `reg_${registrationId.slice(0, 32)}`
        : `rcpt_${Date.now()}`;

      // Razorpay is idempotent for orders with the same receipt
      // If called twice with same registration, Razorpay returns existing order
      const orderResponse = await this.razorpay.orders.create({
        amount: amount * 100,
        currency,
        receipt,
      });

      return orderResponse;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Razorpay createOrder failed: ${msg}`);
      throw new BadRequestException(
        'Failed to create payment order. Please try again.',
      );
    }
  }

  // uses shared verifyRazorpaySignature util instead of duplicating HMAC logic
  verifyWebhook(rawBody: string, signature: string): boolean {
    const webhookSecret = this.configService.get<string>(
      'RAZORPAY_WEBHOOK_SECRET',
    );
    if (!webhookSecret) {
      this.logger.error(
        'RAZORPAY_WEBHOOK_SECRET not configured — all webhooks rejected',
      );
      return false;
    }

    return verifyRazorpaySignature(rawBody, signature, webhookSecret);
  }

  async handleWebhookEvent(
    body: Record<string, unknown>,
  ): Promise<{ status: string }> {
    const eventId = body['event_id'] as string | undefined;
    const eventType = body['event'] as string | undefined;

    if (eventId) {
      try {
        await this.webhookEventRepo.insert({
          razorpay_event_id: eventId,
          event_type: eventType,
        });
      } catch {
        this.logger.warn(`Duplicate Razorpay webhook ignored: ${eventId}`);
        return { status: 'already_processed' };
      }
    }

    if (eventType === 'payment.captured') {
      // validate payload structure with type guards instead of unsafe casts
      const payload = body['payload'];
      if (!payload || typeof payload !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payload object',
        );
      }

      const payment = (payload as Record<string, unknown>)['payment'];
      if (!payment || typeof payment !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payment object',
        );
      }

      const entity = (payment as Record<string, unknown>)['entity'];
      if (!entity || typeof entity !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid entity object',
        );
      }

      const entityObj = entity as Record<string, unknown>;
      const orderId = entityObj['order_id'];
      const paymentId = entityObj['id'];
      const amountValue = entityObj['amount'];

      if (typeof orderId !== 'string' || !orderId) {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid order_id',
        );
      }
      if (typeof paymentId !== 'string' || !paymentId) {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payment id',
        );
      }
      if (typeof amountValue !== 'number' || amountValue < 0) {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid amount',
        );
      }

      const amount = amountValue / 100;

      this.logger.log(
        `Payment captured — Order: ${orderId}, Payment: ${paymentId}, Amount: ₹${amount}`,
      );

      const registration =
        await this.registrationsService.confirmByOrderId(orderId);
      if (registration) {
        await this.transactionsService.create({
          user_id: registration.user.id,
          registration_id: registration.id,
          amount,
          gateway_txn_id: paymentId,
          status: 'success',
        });
        this.auditService.log({
          actorId: null,
          actorRole: 'system',
          action: 'payment.confirmed',
          entityType: 'Registration',
          entityId: registration.id,
          before: { status: 'PENDING' },
          after: { status: 'CONFIRMED', gateway_txn_id: paymentId, amount },
        });
        this.logger.log(
          `Registration ${registration.id} confirmed. Transaction ${paymentId} logged.`,
        );
      } else {
        this.logger.warn(`No registration found for Razorpay order ${orderId}`);
      }
    } else if (eventType === 'payment.failed') {
      // validate payload structure with type guards
      const payload = body['payload'];
      if (!payload || typeof payload !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payload object',
        );
      }

      const payment = (payload as Record<string, unknown>)['payment'];
      if (!payment || typeof payment !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payment object',
        );
      }

      const entity = (payment as Record<string, unknown>)['entity'];
      if (!entity || typeof entity !== 'object') {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid entity object',
        );
      }

      const paymentId = (entity as Record<string, unknown>)['id'];
      if (typeof paymentId !== 'string' || !paymentId) {
        throw new BadRequestException(
          'Invalid webhook payload: missing or invalid payment id',
        );
      }

      this.logger.warn(`Payment failed — Payment ID: ${paymentId}`);
    }

    return { status: 'ok' };
  }

  async refund(
    transactionId: string,
    userId: string,
    userRole: string = 'user',
  ): Promise<unknown> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'Payments are not configured on this server.',
      );
    }
    const transaction = await this.transactionsService.findOne(
      transactionId,
      userId,
    );
    if (!transaction) throw new BadRequestException('Transaction not found.');

    // prevent duplicate refunds
    if (transaction.status === 'refunded') {
      throw new BadRequestException(
        'This transaction has already been refunded.',
      );
    }
    if (transaction.status !== 'success') {
      throw new BadRequestException(
        'Only successful transactions can be refunded.',
      );
    }
    // pass actor information for audit trail
    return this.processRazorpayRefund(
      transaction.gateway_txn_id,
      transactionId,
      userId,
      userRole,
    );
  }

  async refundByRegistrationId(registrationId: string): Promise<void> {
    if (!this.razorpay) return;

    const transactions =
      await this.transactionsService.findByRegistrationId(registrationId);
    const successful = transactions.find((t) => t.status === 'success');
    if (!successful) return;

    try {
      await this.processRazorpayRefund(
        successful.gateway_txn_id,
        successful.id,
      );
      this.logger.log(`Auto-refund issued for registration ${registrationId}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Auto-refund FAILED for registration ${registrationId} (txn ${successful.id}): ${msg}`,
      );
    }
  }

  private async processRazorpayRefund(
    gatewayTxnId: string,
    transactionId: string,
    actorId?: string,
    actorRole?: string,
  ): Promise<unknown> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'Payments are not configured on this server.',
      );
    }
    try {
      const refund = await this.razorpay.payments.refund(gatewayTxnId, {
        speed: 'normal',
      });
      await this.transactionsService.updateStatus(transactionId, 'refunded');
      // store refund ID to prevent duplicate refunds
      await this.transactionsService.updateRefundId(transactionId, refund.id);

      // log refund audit trail with actor information (who requested refund)
      this.auditService.log({
        actorId: actorId ?? null,
        actorRole: actorRole ?? 'system',
        action: 'payment.refunded',
        entityType: 'Transaction',
        entityId: transactionId,
        before: { status: 'success' },
        // mask PII in audit logs (only log refund ID, not transaction/amount details)
        after: { status: 'refunded', razorpay_refund_id: refund.id },
      });
      return refund;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      // don't log payment IDs in error messages that might be stored/exposed
      this.logger.error(`Razorpay refund failed: ${msg}`);
      throw new BadRequestException('Refund failed. Please contact support.');
    }
  }
}
