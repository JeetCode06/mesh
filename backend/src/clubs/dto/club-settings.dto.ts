import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsHexColor,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ClubModulesDto {
  @IsOptional() @IsBoolean() recruitment?: boolean;
  @IsOptional() @IsBoolean() polls?: boolean;
  @IsOptional() @IsBoolean() volunteers?: boolean;
  @IsOptional() @IsBoolean() certificates?: boolean;
  @IsOptional() @IsBoolean() photos?: boolean;
  @IsOptional() @IsBoolean() funds?: boolean;
  @IsOptional() @IsBoolean() paperwork?: boolean;
}

export class ClubLinkDto {
  @IsString()
  @MaxLength(30)
  label!: string;

  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  url!: string;
}

/** Fields a lead can change; omitted fields keep their current value. */
export class UpdateClubSettingsDto {
  @ApiProperty({ required: false, type: ClubModulesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ClubModulesDto)
  modules?: ClubModulesDto;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  tagline?: string;

  @ApiProperty({ required: false, example: '#FFA600' })
  @IsOptional()
  @IsHexColor()
  color?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2000)
  banner_url?: string;

  @ApiProperty({ required: false, type: [ClubLinkDto] })
  @IsOptional()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ClubLinkDto)
  links?: ClubLinkDto[];

  @ApiProperty({ required: false, example: 'roboticsclub@okaxis' })
  @IsOptional()
  @Matches(/^[\w.-]{2,256}@[a-zA-Z]{2,64}$/, {
    message: 'upi_id must look like name@bank',
  })
  upi_id?: string;
}

export class SetPositionDto {
  @ApiProperty({ example: 'Treasurer', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  position!: string | null;
}

export class SetClubVerifiedDto {
  @IsBoolean()
  verified!: boolean;
}
