import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SubmitUtrDto {
  /** The UPI transaction reference (UTR / UPI Ref No.) from the payer's app. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  utr!: string;
}
