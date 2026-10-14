import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IntegrationsService, ApiKeyPrincipal } from './integrations.service';
import type { ApiScope } from './entities/integrations.entities';

export const REQUIRED_SCOPE = 'mesh:required-scope';
/** The scope a key needs for this route. */
export const RequiresScope = (scope: ApiScope) =>
  SetMetadata(REQUIRED_SCOPE, scope);

export type ApiKeyRequest = Request & { apiKey?: ApiKeyPrincipal };

/**
 * Club API keys, sent as "Authorization: Bearer msh_..." or "X-Api-Key".
 * The key decides the club; a route may also require a scope.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly integrations: IntegrationsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<ApiKeyRequest>();
    const header = req.headers.authorization ?? '';
    const raw = header.startsWith('Bearer ')
      ? header.slice(7).trim()
      : String(req.headers['x-api-key'] ?? '').trim();
    const principal = raw ? await this.integrations.authenticate(raw) : null;
    if (!principal)
      throw new UnauthorizedException('A valid club API key is required.');

    const scope = this.reflector.get<ApiScope | undefined>(
      REQUIRED_SCOPE,
      ctx.getHandler(),
    );
    if (scope && !principal.scopes.includes(scope)) {
      throw new ForbiddenException(
        `This key doesn't have the "${scope}" scope.`,
      );
    }
    req.apiKey = principal;
    return true;
  }
}
