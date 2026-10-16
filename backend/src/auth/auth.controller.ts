import {
  Body,
  Controller,
  Post,
  Get,
  HttpCode,
  HttpStatus,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import type { Request as ExpressRequest } from 'express';
import { AuthService } from './auth.service';
import { TotpService } from './totp.service';
import { UsersService } from '../users/users.service';
import { TempTokenGuard, TempTokenPayload } from './guards/temp-token.guard';
import { JwtRefreshGuard } from './jwt-refresh.guard';
import { TotpCodeDto } from './dto/totp-code.dto';
import { SignUpDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

const THROTTLE_AUTH_SENSITIVE = {
  default: { limit: 3, ttl: 180_000 },
} as const;
const THROTTLE_LOGIN = { default: { limit: 10, ttl: 60_000 } } as const;
const THROTTLE_2FA = { default: { limit: 5, ttl: 60_000 } } as const;

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly totpService: TotpService,
    private readonly usersService: UsersService,
  ) {}

  // rate limit signup to prevent account enumeration attacks
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('signup')
  @ApiOperation({
    summary: 'Register a new account — sends a 6-digit OTP to verify email',
  })
  signUp(@Body() dto: SignUpDto): Promise<unknown> {
    return this.authService.signUp(
      dto.name,
      dto.email,
      dto.password,
      dto.roll_number,
      dto.college,
    );
  }

  @Throttle(THROTTLE_LOGIN)
  @HttpCode(HttpStatus.OK)
  @Post('login')
  signIn(@Body() dto: LoginDto): Promise<unknown> {
    return this.authService.signIn(dto.email, dto.password);
  }

  @Throttle(THROTTLE_LOGIN)
  @HttpCode(HttpStatus.OK)
  @Post('google')
  @ApiOperation({
    summary: 'Sign in with a Google ID token; creates the account on first use',
  })
  signInWithGoogle(
    @Body() dto: GoogleSignInDto,
    @Request() req: ExpressRequest,
  ): Promise<unknown> {
    return this.authService.signInWithGoogle(
      dto.credential,
      req.ip,
      dto.college,
    );
  }

  @UseGuards(AuthGuard('jwt-pending'))
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Request() req: ExpressRequest): Promise<unknown> {
    return this.authService.logout(req.user!.id);
  }

  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refreshTokens(@Request() req: ExpressRequest): Promise<unknown> {
    const user = req.user as unknown as { sub: string; refreshToken: string };
    return this.authService.refreshTokens(user.sub, user.refreshToken);
  }

  @Get('me')
  @UseGuards(AuthGuard('jwt-pending'))
  @ApiBearerAuth()
  getMe(@Request() req: ExpressRequest): Promise<unknown> {
    return this.usersService.findOne(req.user!.id);
  }

  // ---------------------------------------------------------------------------
  // Email verification
  // ---------------------------------------------------------------------------

  // rate limit email verification to prevent OTP brute force attacks
  // uses 'jwt-pending' (not 'jwt') — the regular strategy rejects unverified
  // users, which would make this endpoint permanently unreachable for them
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('verify-email')
  @UseGuards(AuthGuard('jwt-pending'))
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify email address using the 6-digit OTP sent on signup',
  })
  verifyEmail(
    @Request() req: ExpressRequest,
    @Body() dto: VerifyEmailDto,
  ): Promise<unknown> {
    return this.authService.verifyEmail(req.user!.id, dto.otp);
  }

  @Throttle(THROTTLE_AUTH_SENSITIVE)
  @Post('resend-verification')
  @UseGuards(AuthGuard('jwt-pending'))
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resend the email verification OTP (invalidates the previous one)',
  })
  resendVerification(@Request() req: ExpressRequest): Promise<unknown> {
    return this.authService.resendVerification(req.user!.id);
  }

  // ---------------------------------------------------------------------------
  // Password reset
  // ---------------------------------------------------------------------------

  @Throttle(THROTTLE_AUTH_SENSITIVE)
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password-reset link' })
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<unknown> {
    return this.authService.forgotPassword(dto.email);
  }

  // rate limit password reset to prevent token brute force attacks
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reset password using the token from the reset email',
  })
  resetPassword(@Body() dto: ResetPasswordDto): Promise<unknown> {
    return this.authService.resetPassword(dto.token, dto.password);
  }

  // ---------------------------------------------------------------------------
  // Optional two-factor sign-in (TOTP), available to every account
  // ---------------------------------------------------------------------------

  /** Step 1 of enrollment: returns otpauth:// URI to scan + backup codes (shown once). */
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle(THROTTLE_2FA)
  @Post('2fa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Generate a TOTP secret and QR URI to start enrolling in 2FA',
  })
  setup2fa(@Request() req: ExpressRequest): Promise<unknown> {
    return this.totpService.setupTotp(req.user!.id, req.user!.email);
  }

  /** Step 2 of enrollment: confirm with first live 6-digit code to activate 2FA. */
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle(THROTTLE_2FA)
  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activate 2FA by verifying the first live TOTP code',
  })
  enable2fa(
    @Request() req: ExpressRequest,
    @Body() dto: TotpCodeDto,
  ): Promise<unknown> {
    return this.totpService.enableTotp(req.user!.id, dto.code);
  }

  /** Disable 2FA — requires current TOTP code or a backup code. */
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable 2FA (requires live TOTP or backup code)' })
  disable2fa(
    @Request() req: ExpressRequest,
    @Body() dto: TotpCodeDto,
  ): Promise<unknown> {
    return this.totpService.disableTotp(req.user!.id, dto.code);
  }

  /**
   * Second step of a 2FA sign-in — exchange the 5-min temp_token + TOTP code
   * for a full JWT pair with twofa_verified: true in the payload.
   */
  @UseGuards(TempTokenGuard)
  @Throttle(THROTTLE_2FA)
  @Post('2fa/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete a 2FA sign-in with a TOTP or backup code',
  })
  verify2fa(
    @Request() req: ExpressRequest & { tempUser: TempTokenPayload },
    @Body() dto: TotpCodeDto,
  ): Promise<unknown> {
    return this.authService.complete2faLogin(req.tempUser, dto.code);
  }
}
