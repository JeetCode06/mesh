import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  Equals,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ValidateNested } from 'class-validator';
import { NewCollegeDto } from '../../colleges/dto/new-college.dto';

export class SignUpDto {
  @ApiProperty({ example: 'Riya Sharma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  // No hardcoded single-domain regex here: the platform is multi-tenant, so the
  // email domain is validated at runtime in auth.service.ts against the
  // colleges.domain_suffix table (students from any registered college can sign up).
  @ApiProperty({ example: 'student@yourcollege.edu' })
  @IsEmail()
  @MaxLength(254) // limit email length per RFC 5321
  email: string;

  @ApiProperty({ example: 'secret123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt silently truncates at 72 bytes
  password: string;

  @ApiProperty({ example: 'B210123CS', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(20)
  roll_number?: string;

  /** They agreed to the terms and privacy policy. */
  @ApiProperty({ example: true })
  @Equals(true, {
    message: 'Agree to the terms and privacy policy to sign up.',
  })
  accept_terms: boolean;

  /** Only when Mesh doesn't know the email's college yet. */
  @ApiProperty({ type: NewCollegeDto, required: false })
  @IsOptional()
  @ValidateNested()
  @Type(() => NewCollegeDto)
  college?: NewCollegeDto;
}
