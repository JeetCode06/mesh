import {
  IsString,
  IsNotEmpty,
  IsOptional,
  Matches,
  MaxLength,
  IsUrl,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCollegeDto {
  @ApiProperty({ example: 'National Institute of Technology Calicut' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: 'nitc.ac.in' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/^[^@]+\.[^@]+$/, {
    message:
      'domain_suffix must not contain @ (e.g., use nitc.ac.in not @nitc.ac.in)',
  })
  domain_suffix!: string;

  @IsString()
  @IsOptional()
  @MaxLength(2000)
  logo_url?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  location?: string;
}
