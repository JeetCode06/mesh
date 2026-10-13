import { IsUUID, IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AssignVolunteerDto {
  @ApiProperty({ example: 'uuid-of-user-to-assign' })
  @IsUUID()
  userId: string;

  @ApiProperty({ required: false, example: 'Responsible for badge scanning' })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;
}
