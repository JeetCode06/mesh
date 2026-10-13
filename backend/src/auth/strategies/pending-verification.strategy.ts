import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service';
import { UserRole } from '../../users/entities/user.entity';

interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  college_id: string | null;
  plan: string | null;
  tv?: number;
  twofa_pending?: boolean;
  twofa_verified?: boolean;
}

/**
 * Same token validation as JwtStrategy (signature, expiry, revocation), but
 * deliberately omits the is_verified gate. Used only by endpoints an
 * unverified user must be able to reach to *become* verified
 * (verify-email, resend-verification) — using the regular 'jwt' strategy
 * there would be a deadlock, since that strategy rejects unverified users.
 */
@Injectable()
export class PendingVerificationStrategy extends PassportStrategy(
  Strategy,
  'jwt-pending',
) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<Express.User> {
    if (payload.twofa_pending === true) {
      throw new UnauthorizedException(
        'Temp token cannot be used for API access. Complete 2FA via POST /auth/2fa/verify.',
      );
    }

    const user = await this.usersService.findOne(payload.sub);
    if (!user) throw new UnauthorizedException('Account not found.');

    if (payload.tv !== undefined && payload.tv !== user.token_version) {
      throw new UnauthorizedException('Token has been revoked.');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      collegeId: payload.college_id ?? null,
      plan: payload.plan ?? null,
      twofaVerified: payload.twofa_verified ?? false,
    };
  }
}
