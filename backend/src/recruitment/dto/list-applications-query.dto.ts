import { IsEnum, IsOptional } from 'class-validator';
import { ApplicationStatus } from '../entities/application.entity';

/** Query params for GET /recruitment/:id/applications */
export class ListApplicationsQueryDto {
  /**
   * Filter by application status.
   * Omit to return all statuses.
   * e.g. ?status=SHORTLISTED
   */
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;
}
