import {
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

export class CertificateFieldDto {
  @IsString()
  @MaxLength(100)
  variable: string; // must match one of the known variables listed in the entity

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
