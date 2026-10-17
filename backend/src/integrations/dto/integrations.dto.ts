import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { API_SCOPES, WEBHOOK_EVENTS } from '../entities/integrations.entities';

export class CreateApiKeyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(API_SCOPES, { each: true })
  scopes!: string[];
}

export class CreateWebhookDto {
  @IsString()
  @MaxLength(500)
  url!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(WEBHOOK_EVENTS, { each: true })
  events!: string[];
}

export class UpdateWebhookDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  url?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(WEBHOOK_EVENTS, { each: true })
  events?: string[];

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class PublicEventsQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsUUID()
  club_id?: string;

  /** A college's slug, e.g. "nitc". */
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  college?: string;

  /** Colleges in this state, e.g. "Kerala". */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  state?: string;

  /** "true": only events open to every college. */
  @IsOptional()
  @IsIn(['true', 'false'])
  open?: 'true' | 'false';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class PublicClubsQueryDto {
  /** A college's slug, e.g. "nitc". */
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  college?: string;
}
