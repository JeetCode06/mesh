import { IsString, Length } from 'class-validator';

export class TotpCodeDto {
  /** 6-digit TOTP code or 10-char backup code */
  @IsString()
  @Length(6, 10)
  code: string;
}
