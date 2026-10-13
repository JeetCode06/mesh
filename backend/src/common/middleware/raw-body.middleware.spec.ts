import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { RawBodyMiddleware } from './raw-body.middleware';

/**
 * Raw Body Middleware Body Size Limiting Tests
 * Tests configurable body size limits and request validation
 */
describe('RawBodyMiddleware (security)', () => {
  let middleware: RawBodyMiddleware;
  let mockConfigService: any;

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn((key: string) => {
        if (key === 'RAW_BODY_MAX_SIZE') {
          return undefined;
        }
        return undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RawBodyMiddleware,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    middleware = module.get<RawBodyMiddleware>(RawBodyMiddleware);
  });

  describe('Configuration Reading', () => {
    it('should read RAW_BODY_MAX_SIZE from ConfigService', () => {
      mockConfigService.get.mockReturnValue(2097152); // 2MB

      const size = middleware.getMaxBodySize();

      expect(mockConfigService.get).toHaveBeenCalledWith('RAW_BODY_MAX_SIZE');
      expect(size).toBe(2097152);
    });

    it('should default to 1MB when RAW_BODY_MAX_SIZE not configured', () => {
      mockConfigService.get.mockReturnValue(undefined);

      const size = middleware.getMaxBodySize();

      expect(size).toBe(1048576); // 1MB
    });

    it('should use configured value when provided', () => {
      const customLimit = 5242880; // 5MB
      mockConfigService.get.mockReturnValue(customLimit);

      const size = middleware.getMaxBodySize();

      expect(size).toBe(customLimit);
    });

    it('should handle null config gracefully', () => {
      mockConfigService.get.mockReturnValue(null);

      const size = middleware.getMaxBodySize();

      expect(size).toBe(1048576); // Default 1MB
    });
  });

  describe('Request Size Validation', () => {
    it('should allow requests under size limit', async () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.alloc(524288)); // 512KB
          } else if (event === 'end') {
            callback();
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      // Middleware should continue
      expect(next).toHaveBeenCalled();
    });

    it('should reject requests exceeding size limit', async () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.alloc(1572864)); // 1.5MB - exceeds limit
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      // Connection should be destroyed
      expect(res.destroy).toHaveBeenCalled();
    });
  });

  describe('Size Boundary Checks', () => {
    it('should allow requests exactly at size limit', () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.alloc(1048576)); // Exactly 1MB
          } else if (event === 'end') {
            callback();
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(next).toHaveBeenCalled();
    });

    it('should reject requests 1 byte over limit', () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.alloc(1048577)); // 1MB + 1 byte
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(res.destroy).toHaveBeenCalled();
    });
  });

  describe('Cumulative Size Checking', () => {
    it('should accumulate chunks and check total size', () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            // Send multiple chunks totaling > 1MB
            callback(Buffer.alloc(614400)); // 600KB
            callback(Buffer.alloc(614400)); // 600KB more = 1.2MB total
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(res.destroy).toHaveBeenCalled();
    });
  });

  describe('Webhook Payload Handling', () => {
    it('should allow normal webhook payloads under limit', () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const webhookPayload = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: 'payment',
            amount: 50000,
            status: 'captured',
            method: 'upi',
          },
        },
      });

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.from(webhookPayload));
          } else if (event === 'end') {
            callback();
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(next).toHaveBeenCalled();
    });

    it('should reject oversized webhook payloads', () => {
      mockConfigService.get.mockReturnValue(1048576); // 1MB

      const largePayload = Buffer.alloc(2000000); // 2MB

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(largePayload);
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(res.destroy).toHaveBeenCalled();
    });
  });

  describe('Different Configured Limits', () => {
    it('should respect different configured size limits', () => {
      const limits = [
        { configured: 512 * 1024, testSize: 600 * 1024, shouldReject: true },
        {
          configured: 2 * 1024 * 1024,
          testSize: 1.5 * 1024 * 1024,
          shouldReject: false,
        },
        {
          configured: 5 * 1024 * 1024,
          testSize: 3 * 1024 * 1024,
          shouldReject: false,
        },
      ];

      for (const test of limits) {
        mockConfigService.get.mockReturnValue(test.configured);

        const req = {
          on: jest.fn((event, callback) => {
            if (event === 'data') {
              callback(Buffer.alloc(test.testSize));
            } else if (event === 'end' && !test.shouldReject) {
              callback();
            }
          }),
          once: jest.fn(),
        };

        const res = { destroy: jest.fn() };
        const next = jest.fn();

        middleware.use(req as any, res as any, next);

        if (test.shouldReject) {
          expect(res.destroy).toHaveBeenCalled();
        } else {
          expect(next).toHaveBeenCalled();
        }
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle stream errors gracefully', () => {
      mockConfigService.get.mockReturnValue(1048576);

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'error') {
            callback(new Error('Stream error'));
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      // Should handle error without throwing
      expect(res.destroy).toHaveBeenCalled();
    });

    it('should destroy connection on size violation', () => {
      mockConfigService.get.mockReturnValue(1048576);

      const req = {
        on: jest.fn((event, callback) => {
          if (event === 'data') {
            callback(Buffer.alloc(2000000)); // 2MB
          }
        }),
        once: jest.fn(),
      };

      const res = { destroy: jest.fn() };
      const next = jest.fn();

      middleware.use(req as any, res as any, next);

      expect(res.destroy).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Not Using Hardcoded Limit', () => {
    it('should not use hardcoded 1MB if configured differently', () => {
      const configured = 2097152; // 2MB
      mockConfigService.get.mockReturnValue(configured);

      const size = middleware.getMaxBodySize();

      expect(size).toBe(configured);
      expect(size).not.toBe(1048576); // Not hardcoded 1MB
    });

    it('should always check ConfigService first', () => {
      mockConfigService.get.mockReturnValue(5242880); // 5MB

      middleware.getMaxBodySize();

      expect(mockConfigService.get).toHaveBeenCalledWith('RAW_BODY_MAX_SIZE');
    });
  });
});
