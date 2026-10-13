import {
  IsString,
  IsOptional,
  IsBoolean,
  IsInt,
  IsEnum,
  IsUUID,
  IsDateString,
  IsArray,
  IsObject,
  MaxLength,
  Min,
  Max,
  ValidateNested,
  ValidateIf,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { EventStatus } from '../../events/entities/event.entity';
import { RecurrenceType } from '../entities/event-series.entity';

export class RecurrenceConfigDto {
  @IsEnum(RecurrenceType)
  type: RecurrenceType;

  /**
   * ISO date (YYYY-MM-DD) — the last date on which a session may be generated.
   * Required for WEEKLY and BIWEEKLY. Combined with firstSessionStart, this
   * determines how many sessions are created (capped at 52).
   *
   * @ValidateIf returns a proper 422 for missing end_date on
   * WEEKLY/BIWEEKLY instead of a confusing 400 from inside the service.
   */
  @ValidateIf((o: RecurrenceConfigDto) => o.type !== RecurrenceType.CUSTOM)
  @IsDateString()
  end_date?: string;

  /**
   * Explicit session start datetimes (ISO-8601). Required for CUSTOM.
   * Each entry is the start datetime of one session; duration is applied
   * from sessionDurationMinutes. Max 52 entries.
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(52)
  @IsDateString({}, { each: true })
  session_dates?: string[];
}

export class CreateSeriesDto {
  @IsUUID()
  clubId: string;

  @IsString()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsObject()
  @ValidateNested()
  @Type(() => RecurrenceConfigDto)
  recurrence: RecurrenceConfigDto;

  /**
   * ISO-8601 datetime of the first session.
   * Required for WEEKLY and BIWEEKLY — sets both the start date and
   * the time-of-day for all subsequent sessions.
   * Not required for CUSTOM (session_dates carry full datetime info).
   *
   * @ValidateIf ensures the pipe returns a 422 validation error
   * for missing firstSessionStart on WEEKLY/BIWEEKLY, instead of a confusing
   * 400 thrown deep inside the service.
   */
  @ValidateIf(
    (o: CreateSeriesDto) => o.recurrence?.type !== RecurrenceType.CUSTOM,
  )
  @IsDateString()
  firstSessionStart?: string;

  /**
   * Duration of each session in minutes.
   * Applied uniformly to all sessions (WEEKLY/BIWEEKLY/CUSTOM).
   * Min: 15 minutes, Max: 480 minutes (8 hours).
   */
  @IsInt()
  @Min(15)
  @Max(480)
  sessionDurationMinutes: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  venue?: string;

  /**
   * Per-session capacity. 0 = unlimited.
   * All child events are created with this capacity.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  capacity?: number;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /**
   * When true, a single certificate summarising attendance across all sessions
   * is generated after the series ends. Triggered manually by the club lead.
   */
  @IsBoolean()
  certificateAtEnd: boolean;

  /**
   * Initial status for all child events.
   * Defaults to DRAFT — lead publishes manually or pass PUBLISHED to go live immediately.
   */
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;
}
