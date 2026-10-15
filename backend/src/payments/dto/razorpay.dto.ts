import {
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateOrderDto {
  @IsUUID()
  registrationId: string;
}

/** What Razorpay Checkout hands the browser after a successful payment. */
export class VerifyCheckoutDto {
  @IsString()
  @MaxLength(40)
  @Matches(/^order_\w+$/)
  order_id: string;

  @IsString()
  @MaxLength(40)
  @Matches(/^pay_\w+$/)
  payment_id: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  signature: string;
}
