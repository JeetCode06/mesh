import {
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
} from 'class-validator';
import { PaperworkStatus } from '../entities/event-paperwork.entity';
import { KIT_LIMITS } from '../paperwork-kit';

export class SaveKitDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  /** Checked item by item in the service (see paperwork-kit.ts). */
  @IsArray()
  items!: unknown[];

  @IsOptional()
  @IsBoolean()
  is_shared?: boolean;
}

export class ApplyKitDto {
  /** A club kit's id, or "college:<n>" for the college's starter kits. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  kit_id!: string;
}

export class AddPaperworkDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(KIT_LIMITS.title)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(KIT_LIMITS.signer)
  signer!: string;

  @IsOptional()
  @IsBoolean()
  mandatory?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(KIT_LIMITS.leadDays)
  lead_days?: number;

  @IsOptional()
  @IsString()
  @MaxLength(KIT_LIMITS.letter)
  letter?: string;
}

/** Any subset; null clears a field. Assignees may only send the marked ones. */
export class UpdatePaperworkDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(KIT_LIMITS.title)
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(KIT_LIMITS.signer)
  signer?: string;

  @IsOptional()
  @IsBoolean()
  mandatory?: boolean;

  /** Assignees too. */
  @IsOptional()
  @IsIn(Object.values(PaperworkStatus))
  status?: PaperworkStatus;

  @IsOptional()
  @IsDateString()
  due_at?: string | null;

  @IsOptional()
  @IsUUID()
  assignee_id?: string | null;

  /** Assignees too. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  /** Assignees too. A link from POST /upload/document. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  signed_scan_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(KIT_LIMITS.letter)
  letter_template?: string | null;
}
