import { SetMetadata } from '@nestjs/common';
import { PlanFeature } from '../enums/plan-feature.enum';

export const REQUIRES_FEATURE_KEY = 'requires_feature';

/**
 * Gate an endpoint behind a plan feature flag.
 *
 * Usage (with FeatureFlagGuard applied):
 *   @UseGuards(AuthGuard('jwt'), FeatureFlagGuard)
 *   @RequiresFeature(PlanFeature.NAAC_REPORTS)
 *   @Get('naac')
 *   getNaacReport() { ... }
 *
 * SUPERADMIN always bypasses the guard regardless of collegeId.
 * Throws 403 with an upgrade prompt if the feature is not on the college's plan.
 */
export const RequiresFeature = (feature: PlanFeature) =>
  SetMetadata(REQUIRES_FEATURE_KEY, feature);
