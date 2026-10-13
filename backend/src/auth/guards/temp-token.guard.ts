import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { UserRole } from '../../users/entities/user.entity';

export interface TempTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  twofa_pending: true;
}

@Injectable()
export class TempTokenGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(req);
    if (!token) {
      throw new UnauthorizedException(
        'Temp token required in Authorization header.',
      );
    }

    try {
      const payload = this.jwtService.verify<Record<string, unknown>>(token, {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      });

      if (payload['twofa_pending'] !== true) {
        throw new UnauthorizedException('Not a valid 2FA temp token.');
      }

      // Double-cast: Record<string, unknown> → unknown → TempTokenPayload
      (req as Request & { tempUser: TempTokenPayload }).tempUser =
        payload as unknown as TempTokenPayload;

      return true;
    } catch (err: unknown) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException(
        'Invalid or expired temp token. Please log in again.',
      );
    }
  }

  private extractToken(req: Request): string | undefined {
    const [type, token] = req.headers['authorization']?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
