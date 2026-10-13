import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { Request } from 'express';
import { UserRole } from '../../users/entities/user.entity';

/**
 * Applied to all authenticated list endpoints (GET /events, GET /clubs, etc.).
 *
 * SUPERADMIN — passes through with no restriction (cross-college visibility).
 * All other roles — must have a collegeId in their JWT. The interceptor validates
 * this is present; the actual WHERE college_id = $1 filtering is applied in each
 * service using req.user.collegeId.
 */
@Injectable()
export class CollegeScopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user;

    // Unauthenticated requests — handled by individual controllers
    // (public endpoints like GET /events accept ?college_id query param)
    if (!user) return next.handle();

    // SUPERADMIN bypasses all college scoping
    if (user.role === UserRole.SUPERADMIN) return next.handle();

    // Every other authenticated role must have a college association
    if (!user.collegeId) {
      throw new UnauthorizedException(
        'Your account has no college association. Please contact support.',
      );
    }

    return next.handle();
  }
}
