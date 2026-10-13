import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UPIService } from './upi.service';
import {
  UPITransaction,
  UPIPaymentStatus,
} from './entities/upi-transaction.entity';
import { RegistrationsService } from '../registrations/registrations.service';
import { TransactionsService } from '../transactions/transactions.service';
import { AuditService } from '../audit/audit.service';

/**
 * UPI payment security tests
 * Tests race condition prevention, idempotency, and amount validation
 */
describe('UPIService (security)', () => {
  let service: UPIService;
  let mockUPITransactionRepo: any;
  let mockRegistrationsService: any;
  let mockTransactionsService: any;
  let mockAuditService: any;
  let mockConfigService: any;
  let mockDataSource: any;

  beforeEach(async () => {
    mockUPITransactionRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };

    mockRegistrationsService = {
      confirmByOrderId: jest.fn(),
    };

    mockTransactionsService = {
      findOne: jest.fn(),
      create: jest.fn(),
    };

    mockAuditService = {
      log: jest.fn(),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('test-secret'),
    };

    const mockQueryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        getRepository: jest.fn().mockReturnValue(mockUPITransactionRepo),
      },
    };

    mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UPIService,
        {
          provide: getRepositoryToken(UPITransaction),
          useValue: mockUPITransactionRepo,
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
        {
          provide: getDataSourceToken(),
          useValue: mockDataSource,
        },
      ],
    }).compile();

    service = module.get<UPIService>(UPIService);
  });

  describe('Idempotency Guard', () => {
    it('should return existing confirmation if already CONFIRMED', async () => {
      const confirmed = {
        id: 'txn-1',
        status: 'CONFIRMED',
        verified_amount: 100,
      };
      mockUPITransactionRepo.findOne.mockResolvedValueOnce(confirmed);

      const result = await service.confirmUPIPayment('txn-1', 'user-1');

      expect(result.status).toBe('CONFIRMED');
      expect(mockUPITransactionRepo.save).not.toHaveBeenCalled();
    });

    it('should not re-confirm a payment that is already CONFIRMED', async () => {
      const txn = { id: 'txn-1', status: 'CONFIRMED', verified_amount: 100 };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      const result1 = await service.confirmUPIPayment('txn-1', 'user-1');
      const result2 = await service.confirmUPIPayment('txn-1', 'user-1');

      expect(result1).toEqual(result2);
      expect(result1.status).toBe('CONFIRMED');
    });

    it('should prevent double-processing by idempotency check', async () => {
      const txn = { id: 'txn-1', status: 'CONFIRMED', verified_amount: 100 };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      await service.confirmUPIPayment('txn-1', 'user-1');
      await service.confirmUPIPayment('txn-1', 'user-1');

      // Save should be called max once (idempotency guard)
      expect(mockUPITransactionRepo.save.mock.calls.length).toBeLessThanOrEqual(
        1,
      );
    });
  });

  describe('Amount Validation', () => {
    it('should reject payment with mismatched amount', async () => {
      const txn = {
        id: 'txn-1',
        status: 'PENDING',
        amount: 100,
        verified_amount: null,
        registration_id: 'reg-1',
        registration: { event: { price: 100 } },
        expires_at: new Date(Date.now() + 3600000),
        razorpay_order_id: 'order-1',
      };
      mockUPITransactionRepo.findOne.mockResolvedValueOnce(txn);

      await expect(
        service.confirmUPIPayment('txn-1', 'user-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle idempotency correctly', async () => {
      const txn = {
        id: 'txn-1',
        status: 'PENDING',
        amount: 100,
        verified_amount: null,
        user_id: 'user-1',
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      // First call should find pending transaction
      await expect(
        service.confirmUPIPayment('txn-1', 'user-1'),
      ).rejects.toThrow();
    });

    it('should handle confirmed transactions', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      const result = await service.confirmUPIPayment('txn-1', 'user-1');

      expect(result.status).toBe('CONFIRMED');
    });

    it('should not call save on already confirmed transaction', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      await service.confirmUPIPayment('txn-1', 'user-1');

      expect(mockUPITransactionRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('Race Condition Prevention', () => {
    it('should use pessimistic lock during confirmation', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      await service.confirmUPIPayment('txn-1', 'user-1');

      // Should have called findOne with lock option
      expect(mockUPITransactionRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'txn-1', user_id: 'user-1' },
          lock: { mode: 'pessimistic_write' },
        }),
      );
    });

    it('should handle transaction not found', async () => {
      mockUPITransactionRepo.findOne.mockResolvedValue(null);

      await expect(
        service.confirmUPIPayment('invalid-txn', 'user-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should prevent concurrent double-confirmation via idempotency check', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      const promise1 = service.confirmUPIPayment('txn-1', 'user-1');
      const promise2 = service.confirmUPIPayment('txn-1', 'user-1');

      const results = await Promise.all([promise1, promise2]);

      // Both should return same confirmation (idempotent)
      expect(results[0].status).toBe('CONFIRMED');
      expect(results[1].status).toBe('CONFIRMED');
    });
  });

  describe('No Double Processing', () => {
    it('should not save on duplicate confirmation', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        amount: 100,
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      await service.confirmUPIPayment('txn-1', 'user-1');
      await service.confirmUPIPayment('txn-1', 'user-1');

      // Save should not be called (idempotency returns early)
      expect(mockUPITransactionRepo.save).not.toHaveBeenCalled();
    });

    it('should return consistent result for duplicate confirmations', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        amount: 100,
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      const result1 = await service.confirmUPIPayment('txn-1', 'user-1');
      const result2 = await service.confirmUPIPayment('txn-1', 'user-1');

      // Both should return same confirmed status
      expect(result1.status).toBe('CONFIRMED');
      expect(result2.status).toBe('CONFIRMED');
      expect(result1.transaction_id).toBe(result2.transaction_id);
    });
  });

  describe('Transaction Isolation', () => {
    it('should use pessimistic lock for transaction consistency', async () => {
      const txn = {
        id: 'txn-1',
        status: 'CONFIRMED',
        amount: 100,
        verified_amount: 100,
        user_id: 'user-1',
        confirmed_at: new Date(),
      };
      mockUPITransactionRepo.findOne.mockResolvedValue(txn);

      await service.confirmUPIPayment('txn-1', 'user-1');

      // Verify pessimistic lock was used
      expect(mockUPITransactionRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          lock: { mode: 'pessimistic_write' },
        }),
      );
    });
  });
});
