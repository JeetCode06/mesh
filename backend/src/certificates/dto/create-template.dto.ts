import {
  IsIn,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
  Min,
  Max,
  MaxLength,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CERTIFICATE_FONT_KEYS } from '../certificate-fonts';

/** What a certificate field can show; see resolveVariables. */
export const CERTIFICATE_VARIABLES = [
  'student_name',
  'roll_number',
  'event_title',
  'event_date',
  'college_name',
  'club_name',
  'certificate_id',
  'year',
];

export class CertificateFieldDto {
  @IsIn(CERTIFICATE_VARIABLES, {
    message: `variable must be one of: ${CERTIFICATE_VARIABLES.join(', ')}`,
  })
  variable: string;

  @IsNumber()
  @Min(0)
  @Max(10000)
  x: number;

  @IsNumber()
  @Min(0)
  @Max(10000)
  y: number;

  @IsNumber()
  @Min(1)
  @Max(200)
  fontSize: number;

  @IsString()
  @IsOptional()
  @MaxLength(7) // 6 hex digits + # for color validation
  color?: string; // hex e.g. '#1a1a1a'

  @IsEnum(['left', 'center', 'right'])
  @IsOptional()
  align?: 'left' | 'center' | 'right';

  @IsBoolean()
  @IsOptional()
  bold?: boolean;

  @IsIn(CERTIFICATE_FONT_KEYS, {
    message: `font must be one of: ${CERTIFICATE_FONT_KEYS.join(', ')}`,
  })
  @IsOptional()
  font?: string;

  @IsNumber()
  @Min(1)
  @Max(10000)
  @IsOptional()
  width?: number; // required for center/right align to work correctly
}

export class CreateTemplateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CertificateFieldDto)
  fields: CertificateFieldDto[];
}
