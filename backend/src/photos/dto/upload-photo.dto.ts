import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Optional metadata sent alongside the photo file in a multipart/form-data request.
 *
 * The actual file is bound to the `photo` field name by the FileInterceptor.
 * These fields are bound to the request body.
 *
 * Example multipart body:
 *   photo:    <binary>
 *   caption:  "Opening ceremony"
 *   taken_at: "2026-03-20T18:30:00.000Z"
 */
export class UploadPhotoDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  caption?: string;

  /** ISO-8601 timestamp of when the photo was taken (not when it was uploaded). */
  @IsOptional()
  @IsDateString()
  taken_at?: string;
}
