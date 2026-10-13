import {
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsArray,
  IsUUID,
} from 'class-validator';

export class OnboardDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  // non-student only
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  department?: string;

  // student only
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  interest_category_ids?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  club_ids_to_follow?: string[];
}
