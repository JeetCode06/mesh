import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { OperatorsService } from './operators.service';

/** Allows only instance operators. Use after JwtAuthGuard. */
@Injectable()
export class OperatorGuard implements CanActivate {
  constructor(private readonly operators: OperatorsService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.user) throw new UnauthorizedException();
    if (!this.operators.isOperator(req.user.email)) {
      throw new ForbiddenException('Only instance operators can do this.');
    }
    return true;
  }
}
