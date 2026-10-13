import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IsSafeHttpsUrl } from '../../common/utils/validate-url';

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
