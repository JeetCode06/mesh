import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterGuestDto {
  @ApiProperty({ example: 'Arjun Menon' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'arjun@mec.ac.in' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'Model Engineering College' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  institution: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @IsNotEmpty()
  // Accepts 10-digit Indian mobile numbers, optionally prefixed with +91
  @Matches(/^(\+91)?[6-9]\d{9}$/, {
    message: 'Enter a valid Indian mobile number',
  })
  mobile: string;
}
