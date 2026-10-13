import { IsEmail, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'student@nitc.ac.in' })
  @IsEmail()
  @MaxLength(254) // limit email length per RFC 5321
  email: string;
}
