import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtRefreshGuard extends AuthGuard('jwt-refresh') {
  handleRequest<T>(err: any, user: T): T {
    if (err || !user) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    return user;
  }
}
