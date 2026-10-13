import {
  IsString,
  IsInt,
  IsDateString,
  IsNotEmpty,
  MaxLength,
  Min,
  Max,
  IsOptional,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateStationDto {
  @ApiProperty({ example: 'Main Gate' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 5, description: 'Max volunteers at this station' })
  @IsInt()
  @Min(1)
  @Max(10000)
  @IsOptional()
  capacity?: number;

  @ApiProperty({ example: '2026-04-01T08:00:00Z' })
  @IsDateString()
  startTime: string;

  @ApiProperty({ example: '2026-04-01T12:00:00Z' })
  @IsDateString()
  endTime: string;
}
