import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'riya@nitc.ac.in' })
  @IsEmail()
  @MaxLength(254) // limit email length per RFC 5321
  email: string;

  @ApiProperty({ example: 'secret123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256) // limit password length to prevent DoS attacks on bcrypt hashing
  password: string;
}
