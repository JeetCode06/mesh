// Sign-up and password resets hash with the production bcrypt cost, which
// can be slow on a busy machine.
jest.setTimeout(30_000);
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
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';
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
      pendingCollege: jest.fn().mockResolvedValue(null),
    };

    mockCollegeConfig = fakeColleges({
      email_domains: ['example.com', 'test.edu'],
    });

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
          provide: CollegesService,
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

    describe('from a college Mesh does not know yet', () => {
      const newCollege = {
        name: 'Unknown College of Engineering',
        short_name: 'UCE',
        city: 'Thrissur',
        state: 'Kerala',
      };
      beforeEach(() => {
        mockUsersService.findByEmail.mockResolvedValue(null);
        mockCollegeConfig.forEmail.mockResolvedValue(null);
        mockUsersService.create.mockImplementation((data: object) =>
          Promise.resolve({ id: 'user-5', ...data }),
        );
      });

      it('asks the student to add their college', async () => {
        await expect(
          service.signUp(
            'Test User',
            'student@unknown-college.edu',
            'Password123!strong',
          ),
        ).rejects.toMatchObject({ errorCode: 'COLLEGE_NOT_FOUND' });
      });

      it('never treats a personal address as a college', async () => {
        await expect(
          service.signUp(
            'Test User',
            'someone@gmail.com',
            'Password123!strong',
            undefined,
            newCollege,
          ),
        ).rejects.toThrow(ForbiddenException);
      });

      it('holds the college until the email is verified', async () => {
        await service.signUp(
          'Test User',
          'student@unknown-college.edu',
          'Password123!strong',
          undefined,
          newCollege,
        );
        expect(mockUsersService.create).toHaveBeenCalledWith(
          expect.objectContaining({
            college_id: undefined,
            pending_college: newCollege,
          }),
        );
        expect(mockCollegeConfig.addForDomain).not.toHaveBeenCalled();
      });
    });
  });

  describe('signIn', () => {
    it('returns access and refresh tokens on success', async () => {
      const passwordHash = await bcrypt.hash('Password123!strong', 4); // cheap cost; compare works the same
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
      const passwordHash = await bcrypt.hash('Password123!strong', 4); // cheap cost; compare works the same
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
        .mockResolvedValue({ getPayload: () => payload });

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
      mockCollegeConfig.forEmail.mockResolvedValue(null);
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

    it('adds a new college straight away, since Google verified the email', async () => {
      googleSays({ email: 'first@newcollege.ac.in', email_verified: true });
      mockUsersService.findByEmail.mockResolvedValue(null);
      mockCollegeConfig.forEmail.mockResolvedValue(null);
      mockUsersService.create.mockImplementation((data: object) =>
        Promise.resolve({ id: 'user-7', token_version: 0, ...data }),
      );
      const college = {
        name: 'New College',
        short_name: 'NC',
        city: 'Pune',
        state: 'Maharashtra',
      };

      await service.signInWithGoogle('token', undefined, college);

      expect(mockCollegeConfig.addForDomain).toHaveBeenCalledWith(
        'newcollege.ac.in',
        college,
        null,
      );
      expect(mockUsersService.create).toHaveBeenCalledWith(
        expect.objectContaining({ college_id: 'college-new' }),
      );
      expect(mockCollegeConfig.setCreatorIfUnset).toHaveBeenCalledWith(
        'college-new',
        'user-7',
      );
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

  describe('verifyEmail', () => {
    beforeEach(() => {
      mockVerificationTokenRepo.findOne.mockResolvedValue({
        token: '123456',
        expires_at: new Date(Date.now() + 60_000),
      });
      mockUsersService.findOne.mockResolvedValue({
        id: 'user-5',
        email: 'student@unknown-college.edu',
      });
    });

    it('adds the college a sign-up described, then places them in it', async () => {
      const details = {
        name: 'Unknown College of Engineering',
        short_name: 'UCE',
        city: 'Thrissur',
        state: 'Kerala',
      };
      mockUsersService.pendingCollege.mockResolvedValue(details);
      mockCollegeConfig.forEmail.mockResolvedValue(null);

      await service.verifyEmail('user-5', '123456');

      expect(mockCollegeConfig.addForDomain).toHaveBeenCalledWith(
        'unknown-college.edu',
        details,
        'user-5',
      );
      expect(mockUsersService.updateInternal).toHaveBeenCalledWith('user-5', {
        college_id: 'college-new',
        pending_college: null,
      });
    });

    it('joins the college if someone else added it meanwhile', async () => {
      mockUsersService.pendingCollege.mockResolvedValue({
        name: 'x',
        short_name: 'x',
        city: 'x',
        state: 'x',
      });
      // forEmail finds the college now (fakeColleges knows example.edu).
      mockUsersService.findOne.mockResolvedValue({
        id: 'user-5',
        email: 'student@example.com',
      });

      await service.verifyEmail('user-5', '123456');

      expect(mockCollegeConfig.addForDomain).not.toHaveBeenCalled();
      expect(mockUsersService.updateInternal).toHaveBeenCalledWith('user-5', {
        college_id: 'college-1',
        pending_college: null,
      });
    });
  });
});
