import {
  IsEnum,
  IsOptional,
  IsNumber,
  IsString,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { DisputeStatus } from '../../activity-points/entities/point-dispute.entity';

// was @IsString() on status — now uses @IsEnum(DisputeStatus)
export class ReviewDisputeDto {
  @ApiProperty({ enum: DisputeStatus, example: DisputeStatus.APPROVED })
  @IsEnum(DisputeStatus, {
    message: `status must be one of: ${Object.values(DisputeStatus).join(', ')}`,
  })
  status!: DisputeStatus;

  @ApiProperty({ required: false, example: 8 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000000)
  override_points?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewer_note?: string;
}
