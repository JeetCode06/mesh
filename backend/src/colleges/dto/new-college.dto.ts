import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** What a student tells Mesh when adding their college. */
export class NewCollegeDto {
  @ApiProperty({ example: 'National Institute of Technology Calicut' })
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'NITC' })
  @IsString()
  @Matches(/^[\p{L}\p{N} .&-]{1,20}$/u, {
    message: 'short_name: up to 20 letters, numbers and spaces',
  })
  short_name!: string;

  @ApiProperty({ example: 'Kozhikode' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @ApiProperty({ example: 'Kerala' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  state!: string;
}
