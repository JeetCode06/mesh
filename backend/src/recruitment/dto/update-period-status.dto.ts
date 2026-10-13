import { IsEnum } from 'class-validator';
import { ApplicationPeriodStatus } from '../entities/application-period.entity';

/**
 * Body for PATCH /recruitment/:id/status (Club Lead only).
 *
 * Allows a lead to manually transition a period:
 *   OPEN → CLOSED (stop accepting new applications)
 *   CLOSED → RESULTS_ANNOUNCED (notify applicants results are published)
 *
 * Note: this endpoint is a logical extension of the spec — RESULTS_ANNOUNCED
 * must be settable by the lead somehow. Not in the original API surface but
 * necessary for full feature completeness.
 */
export class UpdatePeriodStatusDto {
  @IsEnum(ApplicationPeriodStatus)
  status: ApplicationPeriodStatus;
}
