import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { REQUIRES_FEATURE_KEY } from '../decorators/requires-feature.decorator';
import { PlanFeature } from '../enums/plan-feature.enum';
import { FeatureFlagService } from '../../billing/feature-flag.service';
import { UserRole } from '../../users/entities/user.entity';

/**
 * Works in tandem with @RequiresFeature(PlanFeature.X).
 *
 * Must be applied AFTER AuthGuard('jwt') so req.user is populated:
 *   @UseGuards(AuthGuard('jwt'), FeatureFlagGuard)
 *
 * Resolution:
 *   1. No metadata on handler/class → allow (guard is a no-op)
 *   2. SUPERADMIN (no collegeId) → always allow
 *   3. Feature enabled for college → allow
 *   4. Feature disabled → 403 with upgrade message
 */
@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlagService: FeatureFlagService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PlanFeature | undefined>(
      REQUIRES_FEATURE_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No @RequiresFeature on this route — guard is a no-op.
    if (!feature) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const user = req.user;

    // Unauthenticated — let AuthGuard handle the 401; don't double-reject.
    if (!user) return true;

    // SUPERADMIN has no college scope and bypasses all feature gates.
    if (user.role === UserRole.SUPERADMIN) return true;

    const { collegeId } = user;
    if (!collegeId) {
      throw new ForbiddenException('No college associated with this account.');
    }

    const enabled = await this.featureFlagService.isEnabled(collegeId, feature);
    if (!enabled) {
      throw new ForbiddenException(
        `The "${feature}" feature is not available on your current plan. ` +
          `Please upgrade your subscription to access this feature.`,
      );
    }

    return true;
  }
}
