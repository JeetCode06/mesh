import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TotpService } from './totp.service';
import { UsersService } from '../users/users.service';

describe('AuthController', () => {
  let controller: AuthController;
  let mockAuthService: any;
  let mockTotpService: any;
  let mockUsersService: any;
  let mockJwtService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockAuthService = {
      signUp: jest.fn().mockResolvedValue({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
      }),
      signIn: jest.fn().mockResolvedValue({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
      }),
      refreshTokens: jest.fn().mockResolvedValue({
        access_token: 'new-access-token',
      }),
      forgotPassword: jest.fn().mockResolvedValue({ message: 'Email sent' }),
      resetPassword: jest.fn().mockResolvedValue({ message: 'Password reset' }),
      verifyEmail: jest.fn().mockResolvedValue({ message: 'Email verified' }),
    };

    mockTotpService = {
      setupTotp: jest
        .fn()
        .mockResolvedValue({ secret: 'secret', qr_code: 'qr' }),
      enableTotp: jest.fn().mockResolvedValue({ message: 'TOTP enabled' }),
      disableTotp: jest.fn().mockResolvedValue({ message: 'TOTP disabled' }),
      verifyTotpCode: jest.fn().mockResolvedValue(true),
    };

    mockUsersService = {
      findByEmail: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      updateInternal: jest.fn(),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('jwt-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1' }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: TotpService,
          useValue: mockTotpService,
        },
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: JwtService,
          useValue: mockJwtService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  describe('signUp', () => {
    it('should return tokens on signup', async () => {
      const signupDto = {
        email: 'test@example.com',
        password: 'Password123!',
        name: 'Test User',
        roll_number: 'CS001',
      };

      const result = await controller.signUp(signupDto);

      expect(result).toHaveProperty('access_token');
      expect(result).toHaveProperty('refresh_token');
      expect(mockAuthService.signUp).toHaveBeenCalled();
    });
  });

  describe('signIn', () => {
    it('should return tokens on login', async () => {
      const loginDto = {
        email: 'test@example.com',
        password: 'Password123!',
      };

      const result = await controller.signIn(loginDto);

      expect(result).toHaveProperty('access_token');
      expect(mockAuthService.signIn).toHaveBeenCalled();
    });
  });

  describe('refreshTokens', () => {
    it('should return new access token', async () => {
      const req = { user: { sub: 'user-1', refreshToken: 'refresh-token' } };

      const result = await controller.refreshTokens(req);

      expect(result).toHaveProperty('access_token');
    });
  });

  describe('forgotPassword', () => {
    it('should send reset email', async () => {
      const result = await controller.forgotPassword({
        email: 'test@example.com',
      });

      expect(result).toHaveProperty('message');
    });
  });

  describe('resetPassword', () => {
    it('should reset password', async () => {
      const resetDto = {
        token: 'reset-token',
        newPassword: 'NewPassword123!',
      };

      const result = await controller.resetPassword(resetDto);

      expect(result).toHaveProperty('message');
    });
  });

  describe('verifyEmail', () => {
    it('should verify email', async () => {
      const result = await controller.verifyEmail(
        { user: { id: 'user-1' } },
        {
          otp: '123456',
        },
      );

      expect(result).toHaveProperty('message');
    });
  });
});
