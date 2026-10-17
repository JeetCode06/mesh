import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { FestStatus } from '../entities/fest.entity';
import { IsSafeHttpsUrl } from '../../common/utils/validate-url';

export class CreateFestDto {
  @ApiProperty({ description: 'The hosting club' })
  @IsUUID()
  clubId!: string;

  @ApiProperty({ example: 'Tathva 2026' })
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiProperty({ example: '2026-11-20' })
  @IsDateString()
  startsOn!: string;

  @ApiProperty({ example: '2026-11-22' })
  @IsDateString()
  endsOn!: string;

  /** An uploaded image (POST /upload/image). */
  @IsOptional()
  @IsSafeHttpsUrl({ message: 'bannerUrl must be an image uploaded to Mesh.' })
  @MaxLength(500)
  bannerUrl?: string;

  @IsOptional()
  @IsEnum(FestStatus)
  status?: FestStatus;
}

export class UpdateFestDto extends PartialType(
  OmitType(CreateFestDto, ['clubId'] as const),
) {}

export class InviteFestClubDto {
  @IsUUID()
  club_id!: string;
}
