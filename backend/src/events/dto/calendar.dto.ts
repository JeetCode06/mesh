import { IsDateString, IsOptional, Matches } from 'class-validator';

export class CalendarQueryDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;

  /** A college's slug: only that college's events. Omit for every college. */
  @IsOptional()
  @Matches(/^[a-z0-9-]{1,40}$/)
  college?: string;
}
