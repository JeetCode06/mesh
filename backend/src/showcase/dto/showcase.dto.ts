import { PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** An achievement a club adds by hand. */
export class AchievementDto {
  /** e.g. "Winner", "Best paper", "Gold, 100 m". */
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  title!: string;

  /** Where it was won, e.g. "Smart India Hackathon 2026". */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  event_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  /** yyyy-mm-dd */
  @IsDateString()
  awarded_on!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  rank?: number;

  /** A news story, certificate or results page. */
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  proof_url?: string;

  /** Club members it belongs to. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID(undefined, { each: true })
  user_ids?: string[];
}

export class UpdateAchievementDto extends PartialType(AchievementDto) {}

export class CreditDto {
  @IsUUID()
  club_id!: string;
}

export class SavePageDto {
  /** The blocks, in order. Checked in detail by cleanPage(). */
  @IsArray()
  @ArrayMaxSize(20)
  blocks!: unknown[];
}
