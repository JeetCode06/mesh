import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApplicationStatus } from '../entities/application.entity';

/** Body for PATCH /applications/:id/status (Club Lead only). */
export class UpdateApplicationStatusDto {
  @IsEnum(ApplicationStatus)
  status: ApplicationStatus;

  /**
   * Optional note visible to the applicant (e.g. "Great portfolio —
   * we'd love to have you on the design team.").
   * Stored on the application row regardless of status.
   */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewer_note?: string;
}
