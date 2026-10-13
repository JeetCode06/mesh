import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ScanDto {
  @ApiProperty({ example: 'CC-event-id-user-id-randomhex' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  qr_hash: string;
}
