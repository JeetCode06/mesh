import type { StringValue } from 'ms';
import { TERMS_VERSION } from '../legal/terms';
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersService } from '../users/users.service';
import { CollegesService } from '../colleges/colleges.service';
import { EmailService } from '../email/email.service';
import { AuditService } from '../audit/audit.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { User, UserRole } from '../users/entities/user.entity';
import { OAuth2Client } from 'google-auth-library';
import { VerificationToken } from './entities/verification-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { PasswordHistory } from './entities/password-history.entity';
import { TotpService } from './totp.service';
import { CryptoUtil } from '../common/utils/crypto.util';
import { parseRollNumber } from '../common/utils/parse-roll-number';
import { NewCollegeDto } from '../colleges/dto/new-college.dto';
import { isPersonalDomain } from '../colleges/personal-domains';
import { MeshException } from '../common/exceptions/mesh.exception';
import { ErrorCode } from '../common/errors/error-codes.enum';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MIN = 15;
const RESET_TOKEN_TTL_MIN = 15;
const PASSWORD_HISTORY_LIMIT = 3;

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client();

  constructor(
    private readonly usersService: UsersService,
    private readonly colleges: CollegesService,
    private readonly emailService: EmailService,
    private readonly auditService: AuditService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly totpService: TotpService,
    private readonly cryptoUtil: CryptoUtil,

    @InjectRepository(VerificationToken)
    private readonly verificationTokenRepo: Repository<VerificationToken>,

    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokenRepo: Repository<PasswordResetToken>,

    @InjectRepository(PasswordHistory)
    private readonly passwordHistoryRepo: Repository<PasswordHistory>,
  ) {}

  // validate password complexity (min 12 chars, at least 2 character classes)
  private validatePasswordComplexity(password: string): void {
    if (password.length < 12) {
      throw new BadRequestException(
        'Password must be at least 12 characters long.',
      );
    }

    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasSpecial = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);

    const classCount = [hasLower, hasUpper, hasDigit, hasSpecial].filter(
      Boolean,
    ).length;
    if (classCount < 2) {
      throw new BadRequestException(
        'Password must contain at least 2 character classes (uppercase, lowercase, digits, special characters).',
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Sign up
  // ---------------------------------------------------------------------------

  async signUp(
    name: string,
    email: string,
    pass: string,
    rollNumber?: string,
    newCollege?: NewCollegeDto,
  ): Promise<Record<string, unknown>> {
    this.assertPasswordAuthEnabled();
    // validate password complexity before processing
    this.validatePasswordComplexity(pass);

    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser) throw new ConflictException('Email already registered.');

    // A college Mesh doesn't know yet is created once the email is verified.
    const college = await this.colleges.forEmail(email);
    if (!college) assertCanAddCollege(email, newCollege);

    const hashedPassword = await bcrypt.hash(pass, 12);

    const parsed = parseRollNumber(email, college?.roll_number_pattern);

    const newUser = await this.usersService.create({
      name,
      email,
      password: hashedPassword,
      role: UserRole.STUDENT,
      college_id: college?.id,
      pending_college: college ? null : { ...newCollege! },
      // The sign-up form requires agreeing to the terms.
      terms_version: TERMS_VERSION,
      terms_accepted_at: new Date(),
      ...(rollNumber
        ? { roll_number: rollNumber }
        : parsed
          ? { roll_number: parsed.rollSegment }
          : {}),
      ...(parsed
        ? {
            programme: parsed.programme,
            batch_year: parsed.batchYear,
            department: parsed.department,
          }
        : {}),
    });

    await this.recordPasswordHistory(newUser.id, hashedPassword);
    void this.emailService.sendWelcome(newUser.email, { name: newUser.name });
    await this.sendOtp(newUser.id, newUser.email, newUser.name);

    // do not issue JWT until email is verified
    return {
      message:
        'Account created. Please check your email for a 6-digit OTP to verify your account.',
    };
  }

  // ---------------------------------------------------------------------------
  // Sign in
  // ---------------------------------------------------------------------------

  async signIn(
    email: string,
    pass: string,
    ip?: string,
  ): Promise<Record<string, unknown>> {
    this.assertPasswordAuthEnabled();
    const user = await this.usersService.findByEmailWithPassword(email);

    if (!user) {
      this.auditService.log({
        actorId: null,
        actorRole: 'anonymous',
        action: 'auth.login_failed',
        entityType: 'User',
        entityId: null,
        before: null,
        after: { email, reason: 'user_not_found', ip: ip ?? null },
      });
      throw new UnauthorizedException('Invalid credentials.');
    }

    if (user.locked_until && new Date() < new Date(user.locked_until)) {
      const retryAfterSeconds = Math.ceil(
        (new Date(user.locked_until).getTime() - Date.now()) / 1000,
      );
      throw new HttpException(
        {
          message: `Account locked due to too many failed attempts. Try again in ${LOCKOUT_DURATION_MIN} minutes.`,
          retryAfter: retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // bcrypt silently truncates passwords >72 bytes; validate length before compare
    if (Buffer.byteLength(pass, 'utf8') > 72) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    // Accounts created with Google have no password.
    const passwordValid =
      !!user.password && (await bcrypt.compare(pass, user.password));

    if (!passwordValid) {
      const newAttempts = (user.failed_login_attempts ?? 0) + 1;

      if (newAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockedUntil = new Date();
        lockedUntil.setMinutes(lockedUntil.getMinutes() + LOCKOUT_DURATION_MIN);
        await this.usersService.updateInternal(user.id, {
          failed_login_attempts: newAttempts,
          locked_until: lockedUntil,
        });
        this.auditService.log({
          actorId: user.id,
          actorRole: user.role,
          action: 'auth.account_locked',
          entityType: 'User',
          entityId: user.id,
          before: null,
          after: {
            failed_attempts: newAttempts,
            locked_until: lockedUntil,
            ip: ip ?? null,
          },
        });
        throw new HttpException(
          {
            message: `Too many failed attempts. Account locked for ${LOCKOUT_DURATION_MIN} minutes.`,
            retryAfter: LOCKOUT_DURATION_MIN * 60,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      await this.usersService.updateInternal(user.id, {
        failed_login_attempts: newAttempts,
      });
      this.auditService.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'auth.login_failed',
        entityType: 'User',
        entityId: user.id,
        before: null,
        after: { failed_attempts: newAttempts, ip: ip ?? null },
      });
      throw new UnauthorizedException('Invalid credentials.');
    }

    if ((user.failed_login_attempts ?? 0) > 0 || user.locked_until !== null) {
      await this.usersService.updateInternal(user.id, {
        failed_login_attempts: 0,
        locked_until: null,
      });
    }

    return this.completeSignIn(user, 'password', ip);
  }

  // ---------------------------------------------------------------------------
  // Google sign-in
  // ---------------------------------------------------------------------------

  /** Client ids allowed as the audience of Google ID tokens. */
  get googleClientIds(): string[] {
    return (this.configService.get<string>('GOOGLE_CLIENT_ID') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  /** Whether accounts may sign up and sign in with a password. */
  get passwordAuthEnabled(): boolean {
    return (
      this.configService.get<string>('AUTH_PASSWORD_ENABLED', 'true') !==
      'false'
    );
  }

  assertPasswordAuthEnabled(): void {
    if (!this.passwordAuthEnabled) {
      throw new ForbiddenException(
        'Password sign-in is turned off here. Sign in with Google.',
      );
    }
  }

  /**
   * Signs in with a Google ID token, creating the account on first use.
   * Only verified addresses on the college's domains are accepted.
   */
  async signInWithGoogle(
    credential: string,
    ip?: string,
    newCollege?: NewCollegeDto,
  ): Promise<Record<string, unknown>> {
    const audience = this.googleClientIds;
    if (audience.length === 0) {
      throw new ForbiddenException('Google sign-in is not set up here.');
    }

    let payload: import('google-auth-library').TokenPayload | undefined;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: credential,
        audience,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in failed. Try again.');
    }
    if (!payload?.email || payload.email_verified !== true) {
      throw new UnauthorizedException('Your Google email is not verified.');
    }
    const email = payload.email.toLowerCase();
    let user = await this.usersService.findByEmail(email);
    if (!user) {
      // Google has verified the address, so a new college can be added now.
      let college = await this.colleges.forEmail(email);
      if (!college) {
        assertCanAddCollege(email, newCollege);
        college = await this.colleges.addForDomain(
          emailDomain(email),
          newCollege!,
          null,
        );
      }
      const parsed = parseRollNumber(email, college.roll_number_pattern);
      user = await this.usersService.create({
        name: payload.name?.trim() || email.split('@')[0],
        email,
        password: null,
        role: UserRole.STUDENT,
        college_id: college.id,
        is_verified: true,
        ...(payload.picture ? { avatar_url: payload.picture } : {}),
        ...(parsed
          ? {
              roll_number: parsed.rollSegment,
              programme: parsed.programme,
              batch_year: parsed.batchYear,
              department: parsed.department,
            }
          : {}),
      });
      this.auditService.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'auth.signup',
        entityType: 'User',
        entityId: user.id,
        before: null,
        after: { method: 'google', ip: ip ?? null },
      });
      if (!college.is_verified) {
        await this.colleges.setCreatorIfUnset(college.id, user.id);
      }
    } else if (!user.is_verified) {
      // Google has verified the address, which is all OTP verification does.
      await this.usersService.updateInternal(user.id, { is_verified: true });
      user.is_verified = true;
      await this.joinPendingCollege(user.id, email);
    }

    return this.completeSignIn(user, 'google', ip);
  }

  /**
   * Shared by every sign-in method once the user is known: asks for the
   * second factor if enrolled, otherwise issues a session.
   */
  private async completeSignIn(
    user: User,
    method: 'password' | 'google',
    ip?: string,
  ): Promise<Record<string, unknown>> {
    // Second factor for anyone who has enrolled in 2FA.
    {
      const enrolled = await this.totpService.isTotpEnabled(user.id);
      if (enrolled) {
        const tempToken = await this.jwtService.signAsync(
          {
            sub: user.id,
            email: user.email,
            role: user.role,
            college_id: user.college_id,
            twofa_pending: true,
          },
          {
            secret: this.configService.getOrThrow<string>('JWT_SECRET'),
            expiresIn: '5m' as StringValue,
          },
        );
        return { requires2fa: true, temp_token: tempToken };
      }
    }

    const tokens = await this.getTokens(
      user.id,
      user.email,
      user.role,
      user.college_id,
      user.token_version ?? 0,
      false,
    );
    await this.updateRefreshToken(user.id, tokens.refresh_token);

    this.auditService.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.login_success',
      entityType: 'User',
      entityId: user.id,
      before: null,
      after: { method, ip: ip ?? null },
    });

    return tokens;
  }

  // ---------------------------------------------------------------------------
  // Second step of a 2FA sign-in
  // ---------------------------------------------------------------------------

  async complete2faLogin(
    tempPayload: { sub: string; email: string; role: UserRole },
    code: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const valid = await this.totpService.verifyTotpCode(tempPayload.sub, code);
    if (!valid) {
      throw new UnauthorizedException(
        'Invalid 2FA code. Check your authenticator app or use a backup code.',
      );
    }

    const user = await this.usersService.findOne(tempPayload.sub);
    if (!user) throw new UnauthorizedException('Account not found.');

    const tokens = await this.getTokens(
      user.id,
      user.email,
      user.role,
      user.college_id,
      user.token_version ?? 0,
      true,
    );
    await this.updateRefreshToken(user.id, tokens.refresh_token);

    this.auditService.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'auth.2fa_success',
      entityType: 'User',
      entityId: user.id,
      before: null,
      after: { ip: null },
    });

    return tokens;
  }

  // ---------------------------------------------------------------------------
  // Logout
  // ---------------------------------------------------------------------------

  async logout(userId: string, ip?: string): Promise<{ message: string }> {
    await this.usersService.updateInternal(userId, { refreshTokenHash: null });
    this.auditService.log({
      actorId: userId,
      actorRole: 'user',
      action: 'auth.logout',
      entityType: 'User',
      entityId: userId,
      before: null,
      after: { ip: ip ?? null },
    });
    return { message: 'Logged out successfully.' };
  }

  // ---------------------------------------------------------------------------
  // Refresh tokens
  // ---------------------------------------------------------------------------

  async refreshTokens(
    userId: string,
    refreshToken: string,
  ): Promise<Record<string, unknown>> {
    const user = await this.usersService.findOneWithRefreshToken(userId);
    if (!user) throw new ForbiddenException('Access Denied.');

    if (
      user.refreshTokenHash &&
      !(await bcrypt.compare(refreshToken, user.refreshTokenHash))
    ) {
      // audit log on refresh token reuse (possible token theft)
      this.auditService.log({
        actorId: userId,
        actorRole: user.role,
        action: 'auth.refresh_token_reuse',
        entityType: 'User',
        entityId: userId,
        before: null,
        after: { reason: 'refresh_token_mismatch', sessions_wiped: true },
      });
      await this.usersService.updateInternal(userId, {
        refreshTokenHash: null,
      });
      throw new UnauthorizedException(
        'Session invalidated due to suspicious activity. Please log in again.',
      );
    }

    if (!user.refreshTokenHash) throw new ForbiddenException('Access Denied.');

    const decoded = this.jwtService.decode(refreshToken);
    const twofaVerified = decoded?.['twofa_verified'] === true;

    const tokens = await this.getTokens(
      user.id,
      user.email,
      user.role,
      user.college_id,
      user.token_version ?? 0,
      twofaVerified,
    );
    await this.updateRefreshToken(user.id, tokens.refresh_token);
    return tokens;
  }

  // ---------------------------------------------------------------------------
  // Email verification
  // ---------------------------------------------------------------------------

  async verifyEmail(userId: string, otp: string): Promise<{ message: string }> {
    const record = await this.verificationTokenRepo.findOne({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });

    if (!record) {
      throw new BadRequestException(
        'No verification OTP found. Request a new one.',
      );
    }
    if (new Date() > record.expires_at) {
      await this.verificationTokenRepo.delete({ user_id: userId });
      throw new BadRequestException(
        'OTP has expired. Please request a new one.',
      );
    }
    let otpValid: boolean;
    try {
      otpValid = crypto.timingSafeEqual(
        Buffer.from(record.token),
        Buffer.from(otp),
      );
    } catch {
      throw new BadRequestException('Invalid OTP.');
    }
    if (!otpValid) throw new BadRequestException('Invalid OTP.');

    await this.usersService.updateInternal(userId, { is_verified: true });
    await this.verificationTokenRepo.delete({ user_id: userId });
    const user = await this.usersService.findOne(userId);
    if (user) await this.joinPendingCollege(userId, user.email);
    return { message: 'Email verified successfully.' };
  }

  /**
   * Once a password sign-up's email is verified, the college they described
   * is created (or, if someone added it meanwhile, joined).
   */
  private async joinPendingCollege(userId: string, email: string) {
    const pending = await this.usersService.pendingCollege(userId);
    if (!pending) return;
    const college =
      (await this.colleges.forEmail(email)) ??
      (await this.colleges.addForDomain(emailDomain(email), pending, userId));
    await this.usersService.updateInternal(userId, {
      college_id: college.id,
      pending_college: null,
    });
  }

  async resendVerification(userId: string): Promise<{ message: string }> {
    const user = await this.usersService.findOne(userId);
    if (!user) throw new NotFoundException('User not found.');
    if (user.is_verified)
      throw new BadRequestException('Email is already verified.');

    await this.verificationTokenRepo.delete({ user_id: userId });
    await this.sendOtp(userId, user.email, user.name);
    return { message: 'A new OTP has been sent to your email.' };
  }

  // ---------------------------------------------------------------------------
  // Password reset
  // ---------------------------------------------------------------------------

  async forgotPassword(email: string): Promise<{ message: string }> {
    this.assertPasswordAuthEnabled();
    const SAFE_RESPONSE = {
      message:
        'If that email is registered you will receive a reset link shortly.',
    };

    const user = await this.usersService.findByEmail(email);
    if (!user) return SAFE_RESPONSE;

    await this.passwordResetTokenRepo.delete({ user_id: user.id });

    // hash token before storage (SHA-256)
    const rawToken = this.cryptoUtil.generateToken(32);
    const hashedToken = this.cryptoUtil.hashToken(rawToken);
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + RESET_TOKEN_TTL_MIN);

    const record = this.passwordResetTokenRepo.create({
      user_id: user.id,
      token: hashedToken,
      expires_at: expiresAt,
    });
    await this.passwordResetTokenRepo.save(record);

    // Send unhashed token in email link
    void this.emailService.sendPasswordReset(user.email, {
      name: user.name,
      token: rawToken,
    });
    return SAFE_RESPONSE;
  }

  async resetPassword(
    token: string,
    newPassword: string,
    ip?: string,
  ): Promise<{ message: string }> {
    this.assertPasswordAuthEnabled();
    // hash the provided token and compare against stored hash
    const hashedToken = this.cryptoUtil.hashToken(token);
    const record = await this.passwordResetTokenRepo.findOne({
      where: { token: hashedToken },
    });

    if (!record) {
      throw new BadRequestException(
        'Reset token is invalid or has already been used.',
      );
    }
    if (new Date() > record.expires_at) {
      await this.passwordResetTokenRepo.delete({ id: record.id });
      throw new BadRequestException(
        'Reset token has expired. Please request a new one.',
      );
    }

    // validate password complexity on reset
    this.validatePasswordComplexity(newPassword);

    await this.checkPasswordHistory(record.user_id, newPassword);
    await this.passwordResetTokenRepo.delete({ id: record.id });

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await this.recordPasswordHistory(record.user_id, hashedPassword);

    // increment token_version to invalidate all existing JWTs
    const user = await this.usersService.findOne(record.user_id);
    const newTokenVersion = (user?.token_version ?? 0) + 1;

    await this.usersService.updateInternal(record.user_id, {
      password: hashedPassword,
      refreshTokenHash: null,
      token_version: newTokenVersion,
    });

    this.auditService.log({
      actorId: record.user_id,
      actorRole: 'user',
      action: 'auth.password_reset',
      entityType: 'User',
      entityId: record.user_id,
      before: null,
      after: { sessions_wiped: true, ip: ip ?? null },
    });

    return {
      message:
        'Password reset successfully. Please log in with your new password.',
    };
  }

  // ---------------------------------------------------------------------------
  // S.10 helpers
  // ---------------------------------------------------------------------------

  private async checkPasswordHistory(
    userId: string,
    candidatePassword: string,
  ): Promise<void> {
    const history = await this.passwordHistoryRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
      take: PASSWORD_HISTORY_LIMIT,
    });

    for (const entry of history) {
      if (await bcrypt.compare(candidatePassword, entry.password_hash)) {
        throw new BadRequestException(
          `Your new password must be different from your last ${PASSWORD_HISTORY_LIMIT} passwords.`,
        );
      }
    }
  }

  async recordPasswordHistory(
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await this.passwordHistoryRepo.save(
      this.passwordHistoryRepo.create({
        user_id: userId,
        password_hash: passwordHash,
      }),
    );

    const all = await this.passwordHistoryRepo.find({
      where: { user_id: userId },
      order: { created_at: 'DESC' },
    });
    const toDelete = all.slice(PASSWORD_HISTORY_LIMIT);
    if (toDelete.length > 0) {
      await this.passwordHistoryRepo.remove(toDelete);
    }
  }

  // ---------------------------------------------------------------------------
  // Token helpers
  // ---------------------------------------------------------------------------

  async updateRefreshToken(
    userId: string,
    refreshToken: string,
  ): Promise<void> {
    const hash = await bcrypt.hash(refreshToken, 10);
    await this.usersService.updateInternal(userId, { refreshTokenHash: hash });
  }

  async getTokens(
    userId: string,
    email: string,
    role: UserRole,
    collegeId: string | null,
    tokenVersion: number,
    twofaVerified = false,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const jwtExpiry = this.configService.get<string>('JWT_EXPIRY') ?? '15m';
    const jwtRefreshExpiry =
      this.configService.get<string>('JWT_REFRESH_EXPIRY') ?? '7d';

    const payload: Record<string, unknown> = {
      sub: userId,
      email,
      role,
      college_id: collegeId,
      tv: tokenVersion,
    };
    if (twofaVerified) payload['twofa_verified'] = true;

    const [at, rt] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
        expiresIn: jwtExpiry as StringValue,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: jwtRefreshExpiry as StringValue,
      }),
    ]);

    return { access_token: at, refresh_token: rt };
  }

  private async sendOtp(
    userId: string,
    email: string,
    name: string,
  ): Promise<void> {
    const otp = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15);

    const token = this.verificationTokenRepo.create({
      user_id: userId,
      token: otp,
      expires_at: expiresAt,
    });
    await this.verificationTokenRepo.save(token);
    void this.emailService.sendVerificationEmail(email, { name, otp });
  }
}

function emailDomain(email: string): string {
  return email.split('@').pop()!.trim().toLowerCase();
}

/**
 * Whether a student may add their college: never for personal addresses, and
 * only once they've described it (the web app asks when it sees this error).
 */
function assertCanAddCollege(email: string, details?: NewCollegeDto): void {
  const domain = emailDomain(email);
  if (isPersonalDomain(domain)) {
    throw new ForbiddenException(
      'Use your college email. Personal addresses can register for events as guests.',
    );
  }
  if (!details) {
    throw new MeshException(
      ErrorCode.COLLEGE_NOT_FOUND,
      `Mesh doesn't know ${domain} yet. Add your college to continue.`,
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
