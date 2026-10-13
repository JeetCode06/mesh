import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Used on public endpoints that also want to read req.user when a valid
 * JWT is present (e.g. GET /events — public, but scoped when authenticated).
 * Never throws on missing / invalid token — req.user is simply null.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = Express.User>(_err: unknown, user: TUser): TUser {
    return user ?? (null as unknown as TUser);
  }
}
