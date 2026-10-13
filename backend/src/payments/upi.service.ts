import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';
import {
  UPITransaction,
  UPIPaymentStatus,
} from './entities/upi-transaction.entity';
import { RegistrationsService } from '../registrations/registrations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AuditService } from '../audit/audit.service';

export interface UPIInitiateResult {
  transaction_id: string;
  payment_link: string;
  order_id: string;
  amount: number;
  expires_at: string;
  status: 'PENDING' | 'CONFIRMED';
}

export interface UPIConfirmationResult {
  transaction_id: string;
  status: UPIPaymentStatus;
  message: string;
  confirmed_at?: string;
}

@Injectable()
export class UPIService {
  private readonly razorpay: Razorpay | null = null;
  private readonly logger = new Logger(UPIService.name);
  private readonly UPI_TIMEOUT_MINUTES = 15;

  constructor(
    @InjectRepository(UPITransaction)
    private readonly upiTransactionRepo: Repository<UPITransaction>,
    private readonly configService: ConfigService,
    private readonly registrationsService: RegistrationsService,
    private readonly transactionsService: TransactionsService,
    private readonly auditService: AuditService,
  ) {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET');

    if (keyId && keySecret) {
      this.razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
      this.logger.log('UPI Service initialized with Razorpay');
    } else {
      this.logger.warn('Razorpay credentials not configured — UPI disabled');
    }
  }

  async initiateUPIPayment(
    registrationId: string,
    userId: string,
  ): Promise<UPIInitiateResult> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'UPI payments are not configured on this server.',
      );
    }

    const registration = await this.registrationsService.findOne(
      registrationId,
      userId,
    );
    const amount = Number(registration.event.price);

    if (amount <= 0) {
      throw new BadRequestException(
        'This event is free — no payment required.',
      );
    }

    // Check if there's an existing active UPI transaction
    const existingTransaction = await this.upiTransactionRepo.findOne({
      where: {
        registration_id: registrationId,
        status: UPIPaymentStatus.PENDING,
      },
    });

    if (
      existingTransaction &&
      existingTransaction.expires_at &&
      new Date() < existingTransaction.expires_at
    ) {
      // Return existing transaction if still valid
      return {
        transaction_id: existingTransaction.id,
        payment_link:
          (existingTransaction.metadata?.payment_link as string) ?? '',
        order_id: existingTransaction.razorpay_order_id ?? '',
        amount,
        expires_at: existingTransaction.expires_at.toISOString(),
        status: 'PENDING',
      };
    }

    try {
      // Create Razorpay order for UPI payment
      const order = await this.razorpay.orders.create({
        amount: amount * 100,
        currency: 'INR',
        receipt: `upi_${registrationId.slice(0, 24)}`,
        notes: {
          registration_id: registrationId,
          user_id: userId,
        },
      });

      // Create payment link for UPI
      const paymentLink = await (this.razorpay.paymentLink.create as any)({
        amount: amount * 100,
        currency: 'INR',
        accept_partial: false,
        expire_by: Math.floor(
          (Date.now() + this.UPI_TIMEOUT_MINUTES * 60 * 1000) / 1000,
        ),
        reference_id: registrationId,
        description: `Payment for ${registration.event.title}`,
        notify: {
          sms: true,
          email: true,
        },
        notes: {
          registration_id: registrationId,
          event_title: registration.event.title,
        },
      });

      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + this.UPI_TIMEOUT_MINUTES);

      // Store UPI transaction
      const linkData = paymentLink;
      const upiTransaction = this.upiTransactionRepo.create({
        user_id: userId,
        registration_id: registrationId,
        amount,
        razorpay_order_id: order.id,
        status: UPIPaymentStatus.INITIATED,
        expires_at: expiresAt,
        metadata: {
          payment_link: linkData.short_url,
          razorpay_payment_link_id: linkData.id,
        },
      });

      await this.upiTransactionRepo.save(upiTransaction);

      this.auditService.log({
        actorId: userId,
        actorRole: 'user',
        action: 'payment.upi_initiated',
        entityType: 'Registration',
        entityId: registrationId,
        before: null,
        after: {
          transaction_id: upiTransaction.id,
          order_id: order.id,
          amount,
          expires_at: expiresAt,
        },
      });

      return {
        transaction_id: upiTransaction.id,
        payment_link: linkData.short_url as string,
        order_id: order.id,
        amount,
        expires_at: expiresAt.toISOString(),
        status: 'PENDING',
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to initiate UPI payment: ${msg}`);
      throw new BadRequestException(
        'Failed to initiate UPI payment. Please try again.',
      );
    }
  }

  async confirmUPIPayment(
    transactionId: string,
    userId: string,
  ): Promise<UPIConfirmationResult> {
    if (!this.razorpay) {
      throw new BadRequestException(
        'UPI payments are not configured on this server.',
      );
    }

    // Use pessimistic lock to prevent concurrent confirmation race
    const transaction = await this.upiTransactionRepo.findOne({
      where: { id: transactionId, user_id: userId },
      relations: ['registration', 'registration.event'],
      lock: { mode: 'pessimistic_write' },
    });

    if (!transaction) {
      throw new NotFoundException('UPI transaction not found');
    }

    // Idempotency guard - return early if already confirmed
    if (transaction.status === UPIPaymentStatus.CONFIRMED) {
      return {
        transaction_id: transactionId,
        status: UPIPaymentStatus.CONFIRMED,
        message: 'Payment already confirmed',
        confirmed_at: transaction.confirmed_at?.toISOString(),
      };
    }

    if (new Date() > transaction.expires_at!) {
      transaction.status = UPIPaymentStatus.EXPIRED;
      await this.upiTransactionRepo.save(transaction);
      throw new BadRequestException(
        'Payment link has expired. Please initiate a new payment.',
      );
    }

    try {
      // Check payment status with Razorpay
      if (!transaction.razorpay_order_id) {
        throw new BadRequestException('Order ID not found in transaction');
      }

      const orders = await this.razorpay.orders.fetchPayments(
        transaction.razorpay_order_id,
      );
      const payments = orders.items as any[];

      if (!payments || payments.length === 0) {
        transaction.manual_confirmation_attempts += 1;
        await this.upiTransactionRepo.save(transaction);
        throw new BadRequestException(
          'No payment found. Please ensure you have completed the UPI payment.',
        );
      }

      // Find successful payment
      const successfulPayment = payments.find(
        (p) => p.status === 'captured' || p.status === 'authorized',
      );

      if (!successfulPayment) {
        transaction.manual_confirmation_attempts += 1;
        await this.upiTransactionRepo.save(transaction);
        throw new BadRequestException(
          'Payment not yet captured. Please check your UPI app and try again.',
        );
      }

      // Validate amount matches to prevent fraud
      const expectedAmount = Number(transaction.amount);
      const receivedAmount = successfulPayment.amount / 100; // Convert paise to rupees
      if (Math.abs(receivedAmount - expectedAmount) > 0.01) {
        this.logger.error(
          `Payment amount mismatch for transaction ${transactionId}: expected ${expectedAmount}, received ${receivedAmount}`,
        );
        throw new BadRequestException(
          'Payment amount does not match. Please contact support.',
        );
      }

      // Update transaction as confirmed
      transaction.status = UPIPaymentStatus.CONFIRMED;
      transaction.razorpay_payment_id = successfulPayment.id;
      transaction.vpa = successfulPayment.vpa;
      transaction.upi_address = successfulPayment.method_details?.vpa;
      transaction.confirmed_at = new Date();
      await this.upiTransactionRepo.save(transaction);

      // Confirm registration
      await this.registrationsService.confirmByOrderId(
        transaction.razorpay_order_id,
      );

      // Log transaction
      await this.transactionsService.create({
        user_id: userId,
        registration_id: transaction.registration_id,
        amount: Number(transaction.amount),
        gateway_txn_id: successfulPayment.id,
        status: 'success',
      });

      this.auditService.log({
        actorId: userId,
        actorRole: 'user',
        action: 'payment.upi_confirmed',
        entityType: 'Registration',
        entityId: transaction.registration_id,
        before: { status: 'PENDING' },
        after: {
          status: 'CONFIRMED',
          payment_id: successfulPayment.id,
          vpa: successfulPayment.vpa,
        },
      });

      return {
        transaction_id: transactionId,
        status: UPIPaymentStatus.CONFIRMED,
        message:
          'Payment confirmed successfully. Your registration is complete.',
        confirmed_at: transaction.confirmed_at.toISOString(),
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to confirm UPI payment: ${msg}`);
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        'Failed to verify payment status. Please try again.',
      );
    }
  }

  async checkPaymentStatus(
    transactionId: string,
    userId: string,
  ): Promise<UPIConfirmationResult> {
    const transaction = await this.upiTransactionRepo.findOne({
      where: { id: transactionId, user_id: userId },
    });

    if (!transaction) {
      throw new NotFoundException('UPI transaction not found');
    }

    return {
      transaction_id: transactionId,
      status: transaction.status,
      message: this.getStatusMessage(transaction.status),
      confirmed_at: transaction.confirmed_at?.toISOString(),
    };
  }

  async cleanupExpiredTransactions(): Promise<number> {
    const now = new Date();
    const result = await this.upiTransactionRepo.update(
      {
        status: UPIPaymentStatus.PENDING,
        expires_at: LessThan(now),
      },
      { status: UPIPaymentStatus.EXPIRED },
    );
    return result.affected ?? 0;
  }

  private getStatusMessage(status: UPIPaymentStatus): string {
    switch (status) {
      case UPIPaymentStatus.INITIATED:
        return 'Payment initiated. Please scan the QR code or click the payment link.';
      case UPIPaymentStatus.PENDING:
        return 'Payment is pending. Waiting for confirmation.';
      case UPIPaymentStatus.CONFIRMED:
        return 'Payment confirmed successfully.';
      case UPIPaymentStatus.FAILED:
        return 'Payment failed. Please try again.';
      case UPIPaymentStatus.EXPIRED:
        return 'Payment link has expired. Please initiate a new payment.';
      default:
        return 'Unknown payment status.';
    }
  }
}
