import {
  IsString,
  IsInt,
  Min,
  Max,
  IsOptional,
  MaxLength,
  IsNotEmpty,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CohortBroadcastDto {
  // limit push notification content length
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  body!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  department!: string;

  @ApiProperty()
  @IsInt()
  @Min(2000)
  @Max(2100)
  batch_year!: number;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  college_id?: string;
}
