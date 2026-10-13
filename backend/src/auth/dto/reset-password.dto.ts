import { IsString, MinLength, MaxLength, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
  @ApiProperty({ description: '64-character hex token from the reset email' })
  @IsString()
  @Length(64, 64)
  token: string;

  // was @MinLength(8) only — missing @MaxLength(72).
  // bcrypt silently truncates passwords at 72 bytes, so passwords longer than
  // 72 chars were accepted but stored as a hash of only the first 72 chars.
  // Now matches the correct validation already present in signup.dto.ts.
  @ApiProperty({ example: 'NewP@ssw0rd!', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}
