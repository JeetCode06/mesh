import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import Razorpay from 'razorpay';
import { QueryFailedError, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { verifyRazorpaySignature } from '../common/utils/razorpay-webhook.util';
import { InboxService } from '../inbox/inbox.service';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationsService } from '../registrations/registrations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { WebhookEvent } from './entities/webhook-event.entity';
import { VerifyCheckoutDto } from './dto/razorpay.dto';

/** What the browser needs to open Razorpay Checkout for a registration. */
export interface RazorpayOrder {
  order_id: string;
  /** In paise. */
  amount: number;
  currency: string;
  key_id: string;
  event_title: string;
}

/** Razorpay payment fields Mesh reads. */
interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  status: string;
}

/**
 * Card, netbanking and UPI payments through Razorpay, for servers that set
 * RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Clubs that take money straight to
 * their own UPI ID don't use this (see registrations/upi-payment.ts).
 *
 * The browser pays with Razorpay Checkout against an order made here, then
 * sends back Razorpay's signature; the payment.captured webhook is the
 * backstop when the browser never comes back. Either one confirms the ticket,
 * once.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly razorpay: Razorpay | null = null;
  private readonly keyId: string | null = null;
  private readonly keySecret: string | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(WebhookEvent)
    private readonly webhookEvents: Repository<WebhookEvent>,
    @InjectRepository(Registration)
    private readonly registrations: Repository<Registration>,
    @InjectRepository(ClubMembership)
    private readonly memberships: Repository<ClubMembership>,
    private readonly registrationsService: RegistrationsService,
    private readonly transactionsService: TransactionsService,
    private readonly auditService: AuditService,
    private readonly inbox: InboxService,
  ) {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret) {
      this.logger.log(
        'Razorpay is off (no RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET)',
      );
      return;
    }
    this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    this.keyId = keyId;
    this.keySecret = keySecret;
    // Only for tests against a stand-in; the SDK has no option for it.
    const apiUrl = this.configService.get<string>('RAZORPAY_API_URL');
    if (apiUrl) {
      (
        this.razorpay as unknown as {
          api: { rq: { defaults: { baseURL: string } } };
        }
      ).api.rq.defaults.baseURL = apiUrl;
    }
  }

  /** A Razorpay order for one of the caller's registrations awaiting payment. */
  async createOrder(
    registrationId: string,
    userId: string,
  ): Promise<RazorpayOrder> {
    const razorpay = this.client();
    const registration = await this.registrationsService.findOne(
      registrationId,
      userId,
    );
    if (
      registration.payment_method !== 'RAZORPAY' ||
      registration.status !== RegistrationStatus.PENDING
    ) {
      throw new BadRequestException(
        'This registration isn’t waiting for a Razorpay payment.',
      );
    }
    const amount = this.pricePaise(registration);
    if (amount <= 0) {
      throw new BadRequestException('This event is free.');
    }

    // Reuse the order already made for this registration while it's open.
    if (registration.razorpay_order_id) {
      try {
        const existing = await razorpay.orders.fetch(
          registration.razorpay_order_id,
        );
        if (existing.status !== 'paid' && Number(existing.amount) === amount) {
          return this.orderResult(existing.id, amount, registration);
        }
      } catch (err) {
        this.logger.warn(
          `Could not fetch order ${registration.razorpay_order_id}; making a new one: ${String(err)}`,
        );
      }
    }

    try {
      const order = await razorpay.orders.create({
        amount,
        currency: 'INR',
        receipt: `reg_${registration.id.slice(0, 32)}`,
        notes: { registration_id: registration.id },
      });
      await this.registrationsService.linkOrderId(registration.id, order.id);
      return this.orderResult(order.id, amount, registration);
    } catch (err) {
      this.logger.error(`Razorpay order failed: ${String(err)}`);
      throw new BadRequestException(
        'Could not start the payment. Please try again.',
      );
    }
  }

  /**
   * Called by the browser after Checkout succeeds. Razorpay's signature
   * proves the payment belongs to the order; the payment itself is fetched
   * so the amount and status come from Razorpay, not the browser.
   */
  async verifyCheckout(userId: string, dto: VerifyCheckoutDto) {
    const razorpay = this.client();
    const expected = crypto
      .createHmac('sha256', this.keySecret!)
      .update(`${dto.order_id}|${dto.payment_id}`)
      .digest('hex');
    if (!safeEqual(expected, dto.signature)) {
      throw new BadRequestException('This payment could not be verified.');
    }
    const registration = await this.registrations.findOne({
      where: { razorpay_order_id: dto.order_id, user_id: userId },
    });
    if (!registration) throw new NotFoundException('Registration not found');

    let payment = (await razorpay.payments.fetch(
      dto.payment_id,
    )) as unknown as RazorpayPayment;
    if (payment.order_id !== dto.order_id) {
      throw new BadRequestException('This payment could not be verified.');
    }
    // Accounts without automatic capture leave payments authorised.
    if (payment.status === 'authorized') {
      payment = (await razorpay.payments.capture(
        payment.id,
        payment.amount,
        'INR',
      )) as unknown as RazorpayPayment;
    }
    if (payment.status !== 'captured') {
      throw new BadRequestException('The payment hasn’t gone through yet.');
    }

    await this.recordPayment(payment);
    const after = await this.registrations.findOne({
      where: { id: registration.id },
    });
    return { registration_id: registration.id, status: after?.status };
  }

  verifyWebhook(rawBody: string, signature: string): boolean {
    const secret = this.configService.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!secret) {
      this.logger.error('RAZORPAY_WEBHOOK_SECRET is not set; webhook refused');
      return false;
    }
    return verifyRazorpaySignature(rawBody, signature, secret);
  }

  async handleWebhookEvent(
    body: Record<string, unknown>,
  ): Promise<{ status: string }> {
    const eventId = body['event_id'];
    if (typeof eventId === 'string' && eventId) {
      try {
        await this.webhookEvents.insert({
          razorpay_event_id: eventId,
          event_type: body['event'] as string,
        });
      } catch {
        return { status: 'already_processed' };
      }
    }

    if (body['event'] === 'payment.captured') {
      await this.recordPayment(webhookPayment(body));
    } else if (body['event'] === 'payment.failed') {
      this.logger.warn(`Payment failed: ${webhookPayment(body).id}`);
    }
    return { status: 'ok' };
  }

  /**
   * Records a captured payment once and confirms its ticket. When the seat
   * can't be given any more (the event filled up or was cancelled, or the
   * registration was), the money goes straight back.
   */
  private async recordPayment(payment: RazorpayPayment): Promise<void> {
    const registration = await this.registrations.findOne({
      where: { razorpay_order_id: payment.order_id },
      relations: ['event'],
    });
    if (!registration) {
      this.logger.warn(
        `No registration for Razorpay order ${payment.order_id}`,
      );
      return;
    }

    // The unique payment id makes this the once-only step.
    let transactionId: string;
    try {
      const transaction = await this.transactionsService.create({
        user_id: registration.user_id,
        registration_id: registration.id,
        amount: payment.amount / 100,
        gateway_txn_id: payment.id,
        status: 'success',
      });
      transactionId = transaction.id;
    } catch (err) {
      if (isUniqueViolation(err)) return;
      throw err;
    }

    let confirmed: Registration | null = null;
    if (payment.amount === this.pricePaise(registration)) {
      try {
        confirmed = await this.registrationsService.confirmByOrderId(
          payment.order_id,
        );
      } catch (err) {
        if (!(err instanceof ConflictException)) throw err;
      }
    } else {
      this.logger.error(
        `Razorpay paid ${payment.amount} paise for registration ${registration.id}, expected ${this.pricePaise(registration)}`,
      );
    }

    if (confirmed?.status === RegistrationStatus.CONFIRMED) {
      this.auditService.log({
        actorId: null,
        actorRole: 'system',
        action: 'payment.confirmed',
        entityType: 'Registration',
        entityId: registration.id,
        before: { status: RegistrationStatus.PENDING },
        after: { status: RegistrationStatus.CONFIRMED, payment: payment.id },
      });
      return;
    }

    await this.processRazorpayRefund(payment.id, transactionId).catch(
      () => undefined,
    );
    void this.inbox.notify(registration.user_id, {
      kind: 'payment_refunded',
      title: `Refunded: ${registration.event.title}`,
      body: 'Your payment arrived after the last seat went or the registration closed, so Razorpay is sending it back.',
      link: `/events/${registration.event_id}`,
    });
  }

  /** Refunds a Razorpay payment. Only the host club's leads and treasurers may. */
  async refund(transactionId: string, userId: string): Promise<unknown> {
    this.client();
    const transaction = await this.transactionsService.findOne(transactionId);
    const registration = transaction.registration_id
      ? await this.registrations.findOne({
          where: { id: transaction.registration_id },
          relations: ['event'],
        })
      : null;
    if (!registration?.event) {
      throw new NotFoundException('Transaction not found');
    }
    const membership = await this.memberships.findOne({
      where: { club_id: registration.event.club_id, user_id: userId },
    });
    if (
      membership?.role !== MembershipRole.LEAD &&
      !membership?.can_manage_funds
    ) {
      throw new ForbiddenException(
        'Only the club’s leads and treasurers can refund payments.',
      );
    }
    if (transaction.status !== 'success') {
      throw new BadRequestException(
        transaction.status === 'refunded'
          ? 'This payment has already been refunded.'
          : 'Only completed payments can be refunded.',
      );
    }
    return this.processRazorpayRefund(
      transaction.gateway_txn_id,
      transactionId,
      userId,
      'organiser',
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
      this.logger.log(`Refunded registration ${registrationId}`);
    } catch (err) {
      this.logger.error(
        `Refund failed for registration ${registrationId} (transaction ${successful.id}): ${String(err)}`,
      );
    }
  }

  private async processRazorpayRefund(
    paymentId: string,
    transactionId: string,
    actorId?: string,
    actorRole?: string,
  ): Promise<unknown> {
    const razorpay = this.client();
    try {
      const refund = await razorpay.payments.refund(paymentId, {
        speed: 'normal',
      });
      await this.transactionsService.updateStatus(transactionId, 'refunded');
      await this.transactionsService.updateRefundId(transactionId, refund.id);
      this.auditService.log({
        actorId: actorId ?? null,
        actorRole: actorRole ?? 'system',
        action: 'payment.refunded',
        entityType: 'Transaction',
        entityId: transactionId,
        before: { status: 'success' },
        after: { status: 'refunded', razorpay_refund_id: refund.id },
      });
      return refund;
    } catch (err) {
      this.logger.error(`Razorpay refund failed: ${String(err)}`);
      throw new BadRequestException('Refund failed. Please contact support.');
    }
  }

  private client(): Razorpay {
    if (!this.razorpay) {
      throw new BadRequestException(
        'Card and online payments aren’t set up on this server.',
      );
    }
    return this.razorpay;
  }

  /** The price locked in at registration, in paise. */
  private pricePaise(registration: Registration): number {
    const rupees = Number(
      registration.price_at_registration ?? registration.event?.price ?? 0,
    );
    return Math.round(rupees * 100);
  }

  private orderResult(
    orderId: string,
    amount: number,
    registration: Registration,
  ): RazorpayOrder {
    return {
      order_id: orderId,
      amount,
      currency: 'INR',
      key_id: this.keyId!,
      event_title: registration.event.title,
    };
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function isUniqueViolation(err: unknown): boolean {
  return (
    err instanceof QueryFailedError &&
    (err.driverError as { code?: string })?.code === '23505'
  );
}

/** The payment in a webhook body, checked enough to act on. */
function webhookPayment(body: Record<string, unknown>): RazorpayPayment {
  const entity = (
    body['payload'] as { payment?: { entity?: Record<string, unknown> } }
  )?.payment?.entity;
  if (
    !entity ||
    typeof entity.id !== 'string' ||
    typeof entity.order_id !== 'string' ||
    typeof entity.amount !== 'number' ||
    entity.amount < 0
  ) {
    throw new BadRequestException('Invalid webhook payload');
  }
  return {
    id: entity.id,
    order_id: entity.order_id,
    amount: entity.amount,
    status: String(entity.status ?? ''),
  };
}
