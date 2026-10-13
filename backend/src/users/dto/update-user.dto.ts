import {
  IsBoolean,
  Matches,
  IsString,
  IsOptional,
  IsUrl,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

// FIX: Only safe fields allowed here — role, is_verified, password, email
// are intentionally excluded to prevent privilege escalation attacks.
export class UpdateUserDto {
  @ApiProperty({ required: false })
  @IsString()
  @MaxLength(200)
  @IsOptional()
  name?: string;

  @ApiProperty({ required: false })
  @IsUrl()
  @MaxLength(2000)
  @IsOptional()
  avatar_url?: string;

  // 4.1 — students can set their own cohort info
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  department?: string;

  @ApiProperty({ required: false })
  @IsInt()
  @Min(2000)
  @Max(2100)
  @IsOptional()
  batch_year?: number;

  // Shown to connections only, and only when show_phone is on.
  @ApiProperty({ required: false, example: '+919876543210', nullable: true })
  @IsOptional()
  @Matches(/^\+?[0-9 ]{7,19}$/, { message: 'phone must be a phone number' })
  phone?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  show_phone?: boolean;
}
