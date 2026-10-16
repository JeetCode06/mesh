import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, ValidateNested } from 'class-validator';
import { NewCollegeDto } from '../../colleges/dto/new-college.dto';
import { IsJWT, MaxLength } from 'class-validator';

export class GoogleSignInDto {
  @ApiProperty({
    description:
      'The ID token (credential) returned by Google Identity Services',
  })
  @IsJWT()
  @MaxLength(4096)
  credential!: string;

  /** Only when Mesh doesn't know the email's college yet. */
  @ApiProperty({ type: NewCollegeDto, required: false })
  @IsOptional()
  @ValidateNested()
  @Type(() => NewCollegeDto)
  college?: NewCollegeDto;
}
