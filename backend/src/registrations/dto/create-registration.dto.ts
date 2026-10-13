import { IsUUID, IsOptional, IsObject } from 'class-validator';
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

  @ApiProperty({
    required: false,
    description: 'Answers to the registration form, by question id',
  })
  @IsObject()
  @IsOptional()
  answers?: Record<string, unknown>;
}
