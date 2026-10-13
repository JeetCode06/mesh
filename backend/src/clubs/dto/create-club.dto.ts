import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  MaxLength,
  IsUrl,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateClubDto {
  @ApiProperty({ example: 'μLearn NITC' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  description?: string;

  // validate URL format to prevent SSRF/junk values
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUrl(
    { require_protocol: true },
    { message: 'logo_url must be a valid URL with protocol (https://)' },
  )
  @MaxLength(2000)
  logo_url?: string;

  @ApiProperty({ example: 'uuid-of-college' })
  @IsUUID()
  college_id!: string;
}
