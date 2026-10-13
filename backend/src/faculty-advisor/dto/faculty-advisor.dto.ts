import {
  IsString,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AssignFacultyAdvisorDto {
  @ApiProperty()
  @IsUUID()
  user_id: string;

  @ApiProperty()
  @IsString()
  department: string;

  @ApiProperty()
  @IsInt()
  @Min(2000)
  @Max(2100)
  batch_year: number;
}

export class ReviewDisputeDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsString()
  status: 'APPROVED' | 'REJECTED';

  @ApiProperty({ required: false })
  @IsInt()
  @Min(0)
  @Max(1000000)
  @IsOptional()
  override_points?: number;

  @ApiProperty({ required: false })
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  reviewer_note?: string;
}
