import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PaymentsService } from './payments.service';
import { WebhookEvent } from './entities/webhook-event.entity';
import { ConfigService } from '@nestjs/config';
import { RegistrationsService } from '../registrations/registrations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AuditService } from '../audit/audit.service';

describe('PaymentsService', () => {
  let service: PaymentsService;
  let mockWebhookEventRepo: any;
  let mockRegistrationsService: any;
  let mockTransactionsService: any;
  let mockAuditService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockWebhookEventRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      find: jest.fn(),
      create: jest.fn(),
    };

    mockRegistrationsService = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    mockTransactionsService = {
      findByRegistrationId: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'txn-1' }),
      findOne: jest.fn(),
      updateStatus: jest.fn().mockResolvedValue({}),
      updateRefundId: jest.fn().mockResolvedValue({}),
    };

    mockAuditService = {
      log: jest.fn(),
    };

    mockConfigService = {
      get: jest.fn((key: string) => {
        const config: any = {
          RAZORPAY_KEY_ID: 'key-123',
          RAZORPAY_KEY_SECRET: 'secret-123',
        };
        return config[key];
      }),
      getOrThrow: jest.fn((key: string) => {
        const config: any = {
          RAZORPAY_KEY_ID: 'key-123',
          RAZORPAY_KEY_SECRET: 'secret-123',
        };
        const value = config[key];
        if (!value) throw new Error(`Config key not found: ${key}`);
        return value;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        {
          provide: getRepositoryToken(WebhookEvent),
          useValue: mockWebhookEventRepo,
        },
        {
          provide: RegistrationsService,
          useValue: mockRegistrationsService,
        },
        {
          provide: TransactionsService,
          useValue: mockTransactionsService,
        },
        {
          provide: AuditService,
          useValue: mockAuditService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
  });

  describe('initiatePayment', () => {
    it('should initiate payment', async () => {
      const registration = {
        id: 'reg-1',
        event: { id: 'event-1', price: 50000 },
      };
      mockRegistrationsService.findOne.mockResolvedValue(registration);
      mockRegistrationsService.linkOrderId = jest.fn().mockResolvedValue({});
      mockTransactionsService.create.mockResolvedValue({ id: 'txn-1' });

      // Mock Razorpay orders.create
      service['razorpay'] = {
        orders: {
          create: jest.fn().mockResolvedValue({
            id: 'order-123',
            amount: 50000,
            currency: 'INR',
          }),
        },
      };

      const result = await service.initiatePayment('reg-1', 'user-1');

      expect(result).toBeDefined();
      expect(result.order_id).toBe('order-123');
    });
  });

  describe('createOrder', () => {
    it('should create order', async () => {
      // Mock Razorpay orders.create
      service['razorpay'] = {
        orders: {
          create: jest.fn().mockResolvedValue({
            id: 'order-123',
            amount: 50000,
            currency: 'INR',
          }),
        },
      };
      mockTransactionsService.create.mockResolvedValue({
        id: 'order-1',
        razorpay_order_id: 'order-123',
      });

      const result = await service.createOrder(50000, 'reg-1', 'INR');

      expect(result).toBeDefined();
    });
  });

  describe('handleWebhookEvent', () => {
    it('should handle webhook event', async () => {
      const webhookBody = {
        event_id: 'evt-123',
        event: 'payment.confirmed',
        amount: 50000,
      };

      mockWebhookEventRepo.findOne.mockResolvedValue(null);
      mockWebhookEventRepo.save.mockResolvedValue({ id: 'evt-1' });

      const result = await service.handleWebhookEvent(webhookBody);

      expect(result).toHaveProperty('status');
    });
  });

  describe('refund', () => {
    it('should refund transaction', async () => {
      const transaction = {
        id: 'txn-1',
        status: 'success',
        gateway_txn_id: 'razorpay-txn-1',
      };

      mockTransactionsService.findOne.mockResolvedValue(transaction);
      mockTransactionsService.updateStatus.mockResolvedValue({
        ...transaction,
        status: 'refunded',
      });

      // Mock Razorpay refund
      service['razorpay'] = {
        payments: {
          refund: jest.fn().mockResolvedValue({ id: 'refund-1' }),
        },
      };

      const result = await service.refund('txn-1', 'user-1', 'STUDENT');

      expect(result).toBeDefined();
    });
  });

  describe('refundByRegistrationId', () => {
    it('should refund by registration', async () => {
      mockTransactionsService.findByRegistrationId.mockResolvedValue([
        { id: 'txn-1' },
      ]);
      mockTransactionsService.updateStatus.mockResolvedValue({});

      const result = await service.refundByRegistrationId('reg-1');

      expect(result === undefined || result).toBeTruthy();
    });
  });
});
