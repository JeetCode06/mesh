import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { CollegeConfigService } from '../college-config/college-config.service';
import { EmailService } from '../email/email.service';
import { AuditService } from '../audit/audit.service';
import { TotpService } from './totp.service';
import { CryptoUtil } from '../common/utils/crypto.util';
import { VerificationToken } from './entities/verification-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { PasswordHistory } from './entities/password-history.entity';
import { UserRole } from '../users/entities/user.entity';

describe('AuthService', () => {
  let service: AuthService;
  let mockUsersService: any;
  let mockCollegeConfig: any;
  let mockEmailService: any;
  let mockAuditService: any;
  let mockTotpService: any;
  let mockCryptoUtil: any;
  let mockJwtService: any;
  let mockConfigService: any;
  let mockVerificationTokenRepo: any;
  let mockPasswordResetTokenRepo: any;
  let mockPasswordHistoryRepo: any;

  beforeEach(async () => {
    mockUsersService = {
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      findOneWithRefreshToken: jest.fn(),
      create: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      updateInternal: jest.fn(),
    };

    mockCollegeConfig = {
      config: { short_name: 'TC', roll_number_pattern: undefined },
      collegeId: 'college-1',
      isCollegeEmail: jest.fn().mockReturnValue(true),
    };

    mockEmailService = {
      sendWelcome: jest.fn().mockResolvedValue(undefined),
      sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendPasswordReset: jest.fn().mockResolvedValue(undefined),
    };

    mockAuditService = {
      log: jest.fn(),
    };

    mockTotpService = {
      isTotpEnabled: jest.fn().mockResolvedValue(false),
      verifyTotpCode: jest.fn().mockResolvedValue(true),
    };

    // Real CryptoUtil only exposes generateToken/hashToken/encrypt/decrypt —
    // AuthService hashes passwords via bcrypt directly, not through this util.
    mockCryptoUtil = {
      generateToken: jest.fn().mockReturnValue('raw-reset-token'),
      hashToken: jest.fn().mockReturnValue('hashed-reset-token'),
    };

    mockJwtService = {
      signAsync: jest.fn().mockResolvedValue('jwt-token'),
      decode: jest.fn().mockReturnValue({}),
    };

    mockConfigService = {
      get: jest.fn((key: string) => {
        const config: Record<string, string> = {
          JWT_EXPIRY: '15m',
          JWT_REFRESH_EXPIRY: '7d',
        };
        return config[key];
      }),
      getOrThrow: jest.fn((key: string) => {
        const config: Record<string, string> = {
          JWT_SECRET: 'test-secret',
          JWT_REFRESH_SECRET: 'test-refresh-secret',
        };
        const value = config[key];
        if (!value) throw new Error(`Config key not found: ${key}`);
        return value;
      }),
    };

    mockVerificationTokenRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((dto: any) => dto),
      delete: jest.fn(),
    };

    mockPasswordResetTokenRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((dto: any) => dto),
      delete: jest.fn(),
    };

    mockPasswordHistoryRepo = {
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(),
      create: jest.fn((dto: any) => dto),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mockUsersService },
        {
          provide: CollegeConfigService,
          useValue: mockCollegeConfig,
        },
        { provide: EmailService, useValue: mockEmailService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: TotpService, useValue: mockTotpService },
        { provide: CryptoUtil, useValue: mockCryptoUtil },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: getRepositoryToken(VerificationToken),
          useValue: mockVerificationTokenRepo,
        },
        {
          provide: getRepositoryToken(PasswordResetToken),
          useValue: mockPasswordResetTokenRepo,
        },
        {
          provide: getRepositoryToken(PasswordHistory),
          useValue: mockPasswordHistoryRepo,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('signUp', () => {
    it('creates an unverified user and sends a verification OTP', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockCollegeConfig.isCollegeEmail.mockReturnValue(true);
      mockUsersService.create.mockResolvedValue({
        id: 'user-1',
        name: 'Test User',
        email: 'test@example.com',
      });

      const result = await service.signUp(
        'Test User',
        'test@example.com',
        'Password123!strong',
      );

      expect(result).toHaveProperty('message');
      expect(mockUsersService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'test@example.com',
          role: UserRole.STUDENT,
          college_id: 'college-1',
        }),
      );
      expect(mockVerificationTokenRepo.save).toHaveBeenCalled();
    });

    it('rejects a duplicate email with ConflictException', async () => {
      mockUsersService.findByEmail.mockResolvedValue({ id: 'existing-user' });

      await expect(
        service.signUp('Test User', 'test@example.com', 'Password123!strong'),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects passwords under the complexity policy', async () => {
      await expect(
        service.signUp('Test User', 'test@example.com', 'weak'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects signup for an unregistered college domain', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockCollegeConfig.isCollegeEmail.mockReturnValue(false);

      await expect(
        service.signUp(
          'Test User',
          'student@unknown-college.edu',
          'Password123!strong',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('signIn', () => {
    it('returns access and refresh tokens on success', async () => {
      const passwordHash = await bcrypt.hash('Password123!strong', 12);
      mockUsersService.findByEmailWithPassword.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: passwordHash,
        role: UserRole.STUDENT,
        college_id: 'college-1',
        failed_login_attempts: 0,
        locked_until: null,
        token_version: 0,
      });

      const result = await service.signIn(
        'test@example.com',
        'Password123!strong',
      );

      expect(result).toHaveProperty('access_token');
      expect(result).toHaveProperty('refresh_token');
    });

    it('rejects a non-existent user with UnauthorizedException', async () => {
      mockUsersService.findByEmailWithPassword.mockResolvedValue(null);

      await expect(
        service.signIn('nobody@example.com', 'Password123!strong'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects an incorrect password with UnauthorizedException', async () => {
      const passwordHash = await bcrypt.hash('Password123!strong', 12);
      mockUsersService.findByEmailWithPassword.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: passwordHash,
        role: UserRole.STUDENT,
        college_id: 'college-1',
        failed_login_attempts: 0,
        locked_until: null,
        token_version: 0,
      });

      await expect(
        service.signIn('test@example.com', 'WrongPassword123!'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refreshTokens', () => {
    it('rotates and returns a new token pair for a valid refresh token', async () => {
      const refreshTokenHash = await bcrypt.hash('refresh-token-value', 10);
      mockUsersService.findOneWithRefreshToken.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        role: UserRole.STUDENT,
        college_id: 'college-1',
        refreshTokenHash,
        token_version: 0,
      });

      const result = await service.refreshTokens(
        'user-1',
        'refresh-token-value',
      );

      expect(result).toHaveProperty('access_token');
      expect(result).toHaveProperty('refresh_token');
    });

    it('wipes the session and rejects on refresh token reuse/mismatch', async () => {
      const refreshTokenHash = await bcrypt.hash('original-token', 10);
      mockUsersService.findOneWithRefreshToken.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        role: UserRole.STUDENT,
        refreshTokenHash,
        token_version: 0,
      });

      await expect(
        service.refreshTokens('user-1', 'a-different-stolen-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockUsersService.updateInternal).toHaveBeenCalledWith('user-1', {
        refreshTokenHash: null,
      });
    });
  });

  describe('forgotPassword', () => {
    it('always returns a generic message, even for an unknown email', async () => {
      mockUsersService.findByEmail.mockResolvedValue(null);

      const result = await service.forgotPassword('nobody@example.com');

      expect(result).toHaveProperty('message');
      expect(mockEmailService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('emails a reset token for a known user', async () => {
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test User',
      });

      const result = await service.forgotPassword('test@example.com');

      expect(result).toHaveProperty('message');
      expect(mockPasswordResetTokenRepo.save).toHaveBeenCalled();
      expect(mockEmailService.sendPasswordReset).toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('resets the password and invalidates existing sessions for a valid token', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue({
        id: 'reset-1',
        user_id: 'user-1',
        token: 'hashed-reset-token',
        expires_at: new Date(Date.now() + 60_000),
      });
      mockUsersService.findOne.mockResolvedValue({
        id: 'user-1',
        token_version: 0,
      });

      const result = await service.resetPassword(
        'raw-reset-token',
        'NewPassword123!strong',
      );

      expect(result).toHaveProperty('message');
      expect(mockUsersService.updateInternal).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          refreshTokenHash: null,
          token_version: 1,
        }),
      );
    });

    it('rejects an invalid or already-used reset token', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue(null);

      await expect(
        service.resetPassword('bad-token', 'NewPassword123!strong'),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a new password that fails the complexity policy', async () => {
      mockPasswordResetTokenRepo.findOne.mockResolvedValue({
        id: 'reset-1',
        user_id: 'user-1',
        token: 'hashed-reset-token',
        expires_at: new Date(Date.now() + 60_000),
      });

      await expect(
        service.resetPassword('raw-reset-token', 'weak'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('signInWithGoogle', () => {
    const withConfig = (values: Record<string, string>) => {
      mockConfigService.get.mockImplementation(
        (key: string, fallback?: string) => values[key] ?? fallback,
      );
    };
    const googleSays = (payload: Record<string, unknown>) =>
      jest
        .spyOn((service as any).googleClient, 'verifyIdToken')
        .mockResolvedValue({ getPayload: () => payload } as never);

    beforeEach(() => {
      withConfig({ GOOGLE_CLIENT_ID: 'client-1.apps.googleusercontent.com' });
    });

    it('is unavailable when no client id is configured', async () => {
      withConfig({});
      await expect(service.signInWithGoogle('token')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects a token Google does not accept', async () => {
      jest
        .spyOn((service as any).googleClient, 'verifyIdToken')
        .mockRejectedValue(new Error('bad token'));
      await expect(service.signInWithGoogle('token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('rejects addresses outside the college', async () => {
      googleSays({ email: 'someone@gmail.com', email_verified: true });
      mockCollegeConfig.isCollegeEmail.mockReturnValue(false);
      await expect(service.signInWithGoogle('token')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects unverified Google addresses', async () => {
      googleSays({ email: 'a@test.edu', email_verified: false });
      await expect(service.signInWithGoogle('token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('creates a verified, passwordless account on first sign-in', async () => {
      googleSays({
        email: 'New.Student@test.edu',
        email_verified: true,
        name: 'New Student',
      });
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockUsersService.create.mockImplementation((data: object) =>
        Promise.resolve({ id: 'user-9', token_version: 0, ...data }),
      );

      const result = await service.signInWithGoogle('token');

      expect(mockUsersService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'new.student@test.edu',
          password: null,
          is_verified: true,
          college_id: 'college-1',
        }),
      );
      expect(result).toHaveProperty('access_token');
    });

    it('signs in an existing account and marks it verified', async () => {
      googleSays({ email: 'old@test.edu', email_verified: true });
      mockUsersService.findByEmail.mockResolvedValue({
        id: 'user-2',
        email: 'old@test.edu',
        is_verified: false,
        token_version: 0,
      });

      const result = await service.signInWithGoogle('token');

      expect(mockUsersService.create).not.toHaveBeenCalled();
      expect(mockUsersService.updateInternal).toHaveBeenCalledWith('user-2', {
        is_verified: true,
      });
      expect(result).toHaveProperty('access_token');
    });
  });

  describe('when password sign-in is turned off', () => {
    beforeEach(() => {
      mockConfigService.get.mockImplementation((key: string) =>
        key === 'AUTH_PASSWORD_ENABLED' ? 'false' : undefined,
      );
    });

    it('refuses password sign-in and sign-up', async () => {
      await expect(service.signIn('a@test.edu', 'whatever')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.signUp('A', 'a@test.edu', 'Str0ng-Passw0rd!'),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
