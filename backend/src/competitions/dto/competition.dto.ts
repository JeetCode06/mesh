import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

class CriterionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label!: string;

  /** Highest mark for this criterion. */
  @IsInt()
  @Min(1)
  @Max(100)
  max!: number;
}

/** Turning an event into a competition, or changing its rubric and deadline. */
export class SetupCompetitionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CriterionDto)
  rubric!: CriterionDto[];

  /** Entries close then; until the event ends if left out. */
  @IsOptional()
  @IsDateString()
  submissions_close_at?: string | null;
}

export class SubmitEntryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  summary?: string;

  /** Repository, demo, slides: https links. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUrl({ protocols: ['https'], require_protocol: true }, { each: true })
  @MaxLength(500, { each: true })
  links?: string[];

  /** A document uploaded to Mesh (POST /upload/document). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  file_url?: string | null;
}

export class AddJudgeDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ScoreDto {
  /** Marks by criterion id, each from 0 to the criterion's max. */
  @IsObject()
  marks!: Record<string, number>;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

class AwardDto {
  @IsUUID()
  submission_id!: string;

  /** e.g. "Winner", "1st runner-up", "Best design". */
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  title!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  rank?: number;
}

export class PublishResultsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AwardDto)
  awards!: AwardDto[];
}
