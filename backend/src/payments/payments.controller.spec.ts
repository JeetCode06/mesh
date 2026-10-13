import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { UPIService } from './upi.service';

describe('PaymentsController', () => {
  let controller: PaymentsController;
  let mockPaymentsService: any;
  let mockUPIService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockPaymentsService = {
      initiatePayment: jest.fn(),
      verifyWebhook: jest.fn(),
      handleWebhookEvent: jest.fn(),
      refund: jest.fn(),
    };

    mockUPIService = {
      initiateUPIPayment: jest.fn(),
      confirmUPIPayment: jest.fn(),
      checkPaymentStatus: jest.fn(),
    };

    // backs RazorpayIpGuard on POST /payments/webhook — empty allowlist
    // means the guard fail-opens (dev/test convenience), matching prod
    // behaviour when RAZORPAY_WEBHOOK_IPS is unset.
    mockConfigService = {
      get: jest.fn().mockReturnValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        { provide: PaymentsService, useValue: mockPaymentsService },
        { provide: UPIService, useValue: mockUPIService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    controller = module.get<PaymentsController>(PaymentsController);
  });

  describe('initiatePayment', () => {
    it('initiates a Razorpay order for the registration', async () => {
      const mockRequest = { user: { id: 'user-1' } };
      mockPaymentsService.initiatePayment.mockResolvedValue({
        order_id: 'order-1',
        amount: 50000,
        currency: 'INR',
        key_id: 'rzp_test_x',
      });

      const result = await controller.initiatePayment(
        'reg-1',
        mockRequest as any,
      );

      expect(mockPaymentsService.initiatePayment).toHaveBeenCalledWith(
        'reg-1',
        'user-1',
      );
      expect(result).toHaveProperty('order_id', 'order-1');
    });
  });

  describe('handleWebhook', () => {
    it('rejects when the signature is missing or invalid', async () => {
      mockPaymentsService.verifyWebhook.mockReturnValue(false);
      const mockRequest = {
        rawBody: Buffer.from('{}'),
        body: { event: 'payment.captured', created_at: 1700000000 },
      };

      await expect(
        controller.handleWebhook('bad-signature', mockRequest as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects payloads missing required fields', async () => {
      mockPaymentsService.verifyWebhook.mockReturnValue(true);
      const mockRequest = {
        rawBody: Buffer.from('{}'),
        body: {},
      };

      await expect(
        controller.handleWebhook('good-signature', mockRequest as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('delegates a valid, well-formed webhook to PaymentsService', async () => {
      mockPaymentsService.verifyWebhook.mockReturnValue(true);
      mockPaymentsService.handleWebhookEvent.mockResolvedValue({
        status: 'ok',
      });
      const body = { event: 'payment.captured', created_at: 1700000000 };
      const mockRequest = {
        rawBody: Buffer.from(JSON.stringify(body)),
        body,
      };

      const result = await controller.handleWebhook(
        'good-signature',
        mockRequest as any,
      );

      expect(mockPaymentsService.handleWebhookEvent).toHaveBeenCalledWith(body);
      expect(result).toEqual({ status: 'ok' });
    });
  });

  describe('refund', () => {
    it('refunds a transaction on behalf of the requesting user', async () => {
      mockPaymentsService.refund.mockResolvedValue({ id: 'refund-1' });
      const mockRequest = { user: { id: 'user-1' } };

      const result = await controller.refund('txn-1', mockRequest as any);

      expect(mockPaymentsService.refund).toHaveBeenCalledWith(
        'txn-1',
        'user-1',
      );
      expect(result).toEqual({ id: 'refund-1' });
    });
  });

  describe('checkUPIStatus', () => {
    it('returns the Razorpay-UPI transaction status', async () => {
      mockUPIService.checkPaymentStatus.mockResolvedValue({
        transaction_id: 'txn-1',
        status: 'CONFIRMED',
      });
      const mockRequest = { user: { id: 'user-1' } };

      const result = await controller.checkUPIStatus(
        'txn-1',
        mockRequest as any,
      );

      expect(mockUPIService.checkPaymentStatus).toHaveBeenCalledWith(
        'txn-1',
        'user-1',
      );
      expect(result).toHaveProperty('status', 'CONFIRMED');
    });
  });
});
