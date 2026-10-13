import { IsInt, Min, Max } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CastVoteDto {
  @ApiProperty({
    example: 0,
    description: 'Zero-based index of the chosen option',
  })
  @IsInt()
  @Min(0)
  @Max(9) // matches ArrayMaxSize(10) on CreatePollDto
  optionIndex: number;
}
