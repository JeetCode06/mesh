import { IsString, MaxLength } from 'class-validator';

export class AcceptTermsDto {
  /** The version shown to them (GET /meta terms_version). */
  @IsString()
  @MaxLength(20)
  version!: string;
}
