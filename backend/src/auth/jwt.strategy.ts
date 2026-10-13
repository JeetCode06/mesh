import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../users/users.service';
import { UserRole } from '../users/entities/user.entity';
import { TotpService } from './totp.service';

interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  college_id: string | null;
  tv?: number;
  twofa_pending?: boolean;
  twofa_verified?: boolean;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly totpService: TotpService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<Express.User> {
    // Temp tokens must never pass regular JWT guards
    if (payload.twofa_pending === true) {
      throw new UnauthorizedException(
        'Temp token cannot be used for API access. Complete 2FA via POST /auth/2fa/verify.',
      );
    }

    const user = await this.usersService.findOne(payload.sub);
    if (!user) throw new UnauthorizedException('Account not found.');

    // reject unverified accounts. Signups must verify email before gaining API access.
    if (!user.is_verified) {
      throw new UnauthorizedException(
        'Email address not yet verified. Check your inbox for the OTP.',
      );
    }

    // A bumped token_version (password reset, operator revocation) signs the
    // user out of every session.
    if (payload.tv !== undefined && payload.tv !== user.token_version) {
      throw new UnauthorizedException('Token has been revoked.');
    }

    // Anyone enrolled in 2FA must have completed it for this session.
    {
      const enrolled = await this.totpService.isTotpEnabled(user.id);
      if (enrolled && payload.twofa_verified !== true) {
        throw new UnauthorizedException(
          '2FA verification required. Log in again and complete the 2FA step.',
        );
      }
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      collegeId: payload.college_id ?? null,
      twofaVerified: payload.twofa_verified ?? false,
    };
  }
}
