import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class InitiateUPIPaymentDto {
  @ApiProperty({
    description: 'Registration ID for the event',
    example: 'uuid-format',
  })
  @IsUUID()
  registrationId: string;
}

export class ConfirmUPIPaymentDto {
  @ApiProperty({
    description: 'UPI Transaction ID from initiation',
    example: 'uuid-format',
  })
  @IsUUID()
  transactionId: string;
}
