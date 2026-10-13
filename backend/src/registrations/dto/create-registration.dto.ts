import { IsUUID, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateRegistrationDto {
  @ApiProperty({ example: 'uuid-of-event' })
  @IsUUID()
  eventId: string;

  @ApiProperty({
    required: false,
    description: 'Team ID for team registrations',
  })
  @IsUUID()
  @IsOptional()
  teamId?: string;
}
