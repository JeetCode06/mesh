import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateAnnouncementDto {
  @ApiProperty({ example: 'Hackfest 2026 rescheduled to March 15' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  @MaxLength(10000)
  body?: string;

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  club_id?: string;

  @ApiProperty({ required: false })
  @IsUUID()
  @IsOptional()
  college_id?: string;
}
