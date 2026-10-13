import {
  IsString,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  Max,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ActivityCategory } from '../entities/activity-point-rule.entity';
import { IsSafeHttpsUrl } from '../../common/utils/validate-url';

export class CreatePointRuleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  activityType: string;

  @ApiProperty()
  @IsString()
  @MaxLength(300)
  label: string;

  @ApiProperty({ enum: ActivityCategory })
  @IsEnum(ActivityCategory)
  category: ActivityCategory;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(1000000)
  points: number;

  @ApiProperty({ required: false })
  @IsInt()
  @Min(1)
  @Max(1000000)
  @IsOptional()
  maxPoints?: number;

  // categoryWeight is present for backwards compatibility but is NOT mapped
  // to the entity — the ActivityPointRule schema uses category (enum) instead.
  // Do not use this field in service logic.
  @ApiProperty({ required: false, deprecated: true })
  @IsNumber()
  @IsOptional()
  categoryWeight?: number;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(1000)
  description?: string;
}

export class ClaimPointsDto {
  @ApiProperty()
  @IsString()
  @MaxLength(5000)
  activityDetails: string;

  @ApiProperty({
    description:
      'S3 URL returned from POST /upload/image. Must be a publicly accessible HTTPS URL. ' +
      'Omit for membership-type claims where the system already has membership records.',
    example: 'https://bucket.s3.ap-south-1.amazonaws.com/images/proof.jpg',
    required: false,
  })
  @IsSafeHttpsUrl({
    message: 'proofUrl must be a valid, publicly accessible HTTPS URL.',
  })
  @MaxLength(2000)
  @IsOptional()
  proofUrl?: string;

  @ApiProperty({
    description: 'Must match a value in ActivityPointRule.activity_type',
  })
  @IsString()
  @MaxLength(100)
  claimedActivityType: string;

  @ApiProperty({
    description:
      'Semester tag for recurring per-semester claims (club_member, club_office_bearer, etc.). ' +
      'Format: "YYYY-odd" or "YYYY-even", e.g. "2025-odd". ' +
      'Omit for one-off activity claims.',
    required: false,
    example: '2025-odd',
  })
  @IsString()
  @IsOptional()
  @MaxLength(20)
  semester?: string;
}
