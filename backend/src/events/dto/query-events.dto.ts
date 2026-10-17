import {
  IsOptional,
  IsString,
  IsUUID,
  IsInt,
  IsIn,
  Min,
  Max,
  MaxLength,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export class QueryEventsDto {
  @IsOptional()
  @IsString()
  @MaxLength(100) // prevent extremely long search queries
  category?: string;

  @IsOptional()
  @IsUUID()
  club_id?: string;

  /** A college's slug: only that college's events. Omit for every college. */
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  college?: string;

  /** Colleges in this state, e.g. "Kerala". */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  /** Colleges in this city. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  /** "true": only events open to every college. */
  @IsOptional()
  @IsIn(['true', 'false'])
  open?: 'true' | 'false';

  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsIn(['today', 'this_week', 'this_month', 'upcoming'])
  timeframe?: 'today' | 'this_week' | 'this_month' | 'upcoming';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
