import {
  IsString,
  IsOptional,
  IsArray,
  IsObject,
  IsDateString,
  IsInt,
  MaxLength,
  Min,
  ArrayMaxSize,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Form field definition with size constraints.
 * validate nested field definitions to prevent injection attacks
 */
class ApplicationFormFieldDto {
  @IsString()
  @MaxLength(500)
  name: string;

  @IsString()
  @MaxLength(100)
  type: string;

  @IsBoolean()
  @IsOptional()
  required?: boolean;

  @IsString()
  @MaxLength(1000)
  @IsOptional()
  placeholder?: string;

  @IsString()
  @MaxLength(2000)
  @IsOptional()
  description?: string;
}

/**
 * Each element of application_form is a field definition, e.g.:
 *   { name: "Why do you want to join?", type: "text", required: true }
 * The schema is validated — the mobile client renders the form
 * dynamically from this JSONB array.
 */
export class CreateApplicationPeriodDto {
  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  /**
   * Array of form field definition objects.
   * Pass an empty array [] if no structured form is needed
   * (pure expression-of-interest).
   * cap form fields to prevent DOS attacks
   * validate nested field definitions with size constraints
   */
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ApplicationFormFieldDto)
  application_form: ApplicationFormFieldDto[];

  /** ISO-8601 timestamp — when the recruitment window opens. */
  @IsDateString()
  opens_at: string;

  /** ISO-8601 timestamp — when the recruitment window closes. */
  @IsDateString()
  closes_at: string;

  /**
   * Maximum total applicants (PENDING + SHORTLISTED + ACCEPTED combined).
   * Omit or pass null for unlimited.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  max_applicants?: number;
}
