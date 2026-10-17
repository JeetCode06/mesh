import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class SetupTournamentDto {
  @IsIn(['knockout', 'league'])
  format!: 'knockout' | 'league';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  sport?: string;

  /** League points for a win, a draw and a loss. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  points_win?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  points_draw?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  points_loss?: number;
}

export class DrawDto {
  /** Draw in random order rather than registration order. */
  @IsOptional()
  @IsBoolean()
  shuffle?: boolean;
}

export class UpdateMatchDto {
  @IsOptional()
  @IsDateString()
  starts_at?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  venue?: string | null;
}

export class MatchScoreDto {
  @IsInt()
  @Min(0)
  @Max(999)
  home_score!: number;

  @IsInt()
  @Min(0)
  @Max(999)
  away_score!: number;

  @IsIn(['live', 'finished'])
  status!: 'live' | 'finished';

  /** Who goes through when a knockout match ends level (penalties, a toss). */
  @IsOptional()
  @IsIn(['home', 'away'])
  winner?: 'home' | 'away';
}
