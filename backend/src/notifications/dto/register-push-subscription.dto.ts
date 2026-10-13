import {
  IsString,
  IsObject,
  IsOptional,
  IsNumber,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class SubscriptionKeysDto {
  @IsString()
  @MaxLength(500)
  p256dh: string;

  @IsString()
  @MaxLength(500)
  auth: string;
}

export class RegisterPushSubscriptionDto {
  @ApiProperty({
    description: 'Push notification endpoint',
    example: 'https://fcm.googleapis.com/...',
  })
  @IsString()
  @MaxLength(2000)
  endpoint: string;

  @ApiProperty({
    description: 'Push notification subscription keys',
  })
  @IsObject()
  @ValidateNested()
  @Type(() => SubscriptionKeysDto)
  keys: SubscriptionKeysDto;

  @ApiProperty({
    description: 'Subscription expiration time (optional)',
    required: false,
  })
  @IsNumber()
  @IsOptional()
  expirationTime?: number;
}
