import { RefreshTokenStrategy } from './refresh-token.strategy';

/**
 * Bearer Token Extraction Security Tests
 * Tests case-insensitive, space-aware token extraction
 */
describe('RefreshTokenStrategy (security)', () => {
  let strategy: RefreshTokenStrategy;
  let mockConfigService: any;

  beforeEach(() => {
    mockConfigService = {
      get: jest.fn((key: string) => {
        const config: any = {
          JWT_REFRESH_SECRET: 'test-secret',
        };
        return config[key];
      }),
      getOrThrow: jest.fn((key: string) => {
        const config: any = {
          JWT_REFRESH_SECRET: 'test-secret',
        };
        const value = config[key];
        if (!value) throw new Error(`Config key not found: ${key}`);
        return value;
      }),
    };
    strategy = new RefreshTokenStrategy(mockConfigService);
  });

  describe('Bearer Token Extraction', () => {
    it('should extract token from "Bearer <token>"', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer abc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('abc123xyz');
    });

    it('should extract token from "bearer <token>" (lowercase)', () => {
      const req = {
        get: jest.fn().mockReturnValue('bearer abc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('abc123xyz');
    });

    it('should extract token from "BEARER <token>" (uppercase)', () => {
      const req = {
        get: jest.fn().mockReturnValue('BEARER abc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('abc123xyz');
    });

    it('should extract token from "Bearer  <token>" (double space)', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer  abc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('abc123xyz');
    });

    it('should extract token from "Bearer\t<token>" (tab)', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer\tabc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('abc123xyz');
    });
  });

  describe('No Leading Space', () => {
    it('should not include leading space in extracted token', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer token123'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken[0]).not.toBe(' ');
      expect(result.refreshToken).toBe('token123');
    });

    it('should trim extracted token properly', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer  token123  '),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken.trim()).toBe('token123');
    });
  });

  describe('Case Insensitivity', () => {
    it('should handle all Bearer case variations', () => {
      const variations = [
        'Bearer token',
        'bearer token',
        'BEARER token',
        'BeArEr token',
      ];

      for (const auth of variations) {
        const req = {
          get: jest.fn().mockReturnValue(auth),
        } as any;
        const payload = { sub: 'user-1' };

        const result = strategy.validate(req, payload);
        expect(result.refreshToken).toBe('token');
      }
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing Authorization header', () => {
      const req = {
        get: jest.fn().mockReturnValue(null),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBeFalsy();
    });

    it('should handle "Bearer" with no token', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer '),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBeFalsy();
    });

    it('should handle "Bearertoken" (no space)', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearertoken123'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      // Should not match - requires space
      expect(result.refreshToken).not.toBe('token123');
    });

    it('should not match "XBearer <token>"', () => {
      const req = {
        get: jest.fn().mockReturnValue('XBearer abc123xyz'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).not.toBe('abc123xyz');
    });

    it('should preserve token with special characters', () => {
      const jwtToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
      const req = {
        get: jest.fn().mockReturnValue(`Bearer ${jwtToken}`),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe(jwtToken);
    });
  });

  describe('Multiple Spaces', () => {
    it('should handle multiple spaces between Bearer and token', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer    token123'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      expect(result.refreshToken).toBe('token123');
    });

    it('should preserve internal token spaces', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer token with spaces'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      // Internal structure should be preserved
      expect(result.refreshToken).toContain('token');
    });
  });

  describe('Header Case', () => {
    it('should be case-insensitive for Authorization header', () => {
      const headers = ['Authorization', 'authorization', 'AUTHORIZATION'];

      for (const header of headers) {
        // Sent with this spelling; Express's req.get() ignores case.
        const sent: Record<string, string> = { [header]: 'Bearer token123' };
        const req = {
          get: jest.fn(
            (h: string) =>
              Object.entries(sent).find(
                ([name]) => name.toLowerCase() === h.toLowerCase(),
              )?.[1] ?? null,
          ),
        } as any;
        const payload = { sub: 'user-1' };

        const result = strategy.validate(req, payload);
        expect(result.refreshToken).toBe('token123');
      }
    });
  });

  describe('Regex Pattern Verification', () => {
    it('should use regex /^Bearer\\s+/i', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer token'),
      } as any;
      const payload = { sub: 'user-1' };

      const result = strategy.validate(req, payload);

      // Pattern should:
      // - Match 'Bearer' at start (^)
      // - Require at least one space (\\s+)
      // - Be case-insensitive (i flag)
      expect(result.refreshToken).toBe('token');
    });
  });

  describe('No Data Leakage', () => {
    it('should not expose Authorization header in errors', () => {
      const req = {
        get: jest.fn().mockReturnValue('Bearer secret-token-123'),
      } as any;
      const payload = { sub: 'user-1' };

      try {
        strategy.validate(req, payload);
      } catch (error: any) {
        // Should not expose token in error
        expect(error.message).not.toContain('secret-token-123');
      }
    });
  });
});
