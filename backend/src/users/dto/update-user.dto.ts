import {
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
}
