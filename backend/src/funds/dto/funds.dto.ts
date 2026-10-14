import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  ValidateNested,
} from 'class-validator';

/** ₹1 crore, in paise: far above anything a club handles in one line. */
const MAX_PAISE = 1_000_000_000;

export class LedgerEntryDto {
  @IsIn(['income', 'expense'])
  kind!: 'income' | 'expense';

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  category!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_PAISE)
  amount_paise!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  description!: string;

  @IsDateString()
  occurred_on!: string;

  @IsOptional()
  @IsUUID()
  event_id?: string;

  /** A link from POST /upload/document. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  receipt_url?: string;
}

export class LedgerQueryDto {
  @IsOptional()
  @IsUUID()
  event_id?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}

export class ConfirmPaymentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  registration_ids!: string[];
}

export class RejectPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason!: string;
}

export class BudgetLineDto {
  @IsIn(['income', 'expense'])
  kind!: 'income' | 'expense';

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  category!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_PAISE)
  planned_paise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class SaveBudgetDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => BudgetLineDto)
  lines!: BudgetLineDto[];
}

export class ReimbursementDto {
  @IsInt()
  @Min(1)
  @Max(MAX_PAISE)
  amount_paise!: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  category!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  description!: string;

  @IsOptional()
  @IsUUID()
  event_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  receipt_url?: string;
}

export class DecideReimbursementDto {
  @IsIn(['approved', 'rejected', 'paid'])
  status!: 'approved' | 'rejected' | 'paid';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class TreasurerDto {
  @IsBoolean()
  can_manage_funds!: boolean;
}
