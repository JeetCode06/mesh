import {
  IsString,
  IsInt,
  IsOptional,
  Min,
  Max,
  IsDateString,
  IsNumber,
  Matches,
  IsUUID,
  IsBoolean,
  IsEnum,
  MaxLength,
  ValidateIf,
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { EventStatus } from '../entities/event.entity';
import { IsSafeHttpsUrl } from '../../common/utils/validate-url';

function IsAfter(sibling: string, options?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isAfter',
      target: (object as { constructor: new (...args: any[]) => object })
        .constructor,
      propertyName,
      constraints: [sibling],
      options,
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const [siblingField] = args.constraints as [string];
          const siblingValue = (args.object as Record<string, unknown>)[
            siblingField
          ];
          if (!value || !siblingValue) return true;
          return new Date(value as string) > new Date(siblingValue as string);
        },
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} must be after ${args.constraints[0] as string}`;
        },
      },
    });
  };
}

export class CreateEventDto {
  @ApiProperty({ example: 'uuid-of-club' })
  @IsUUID()
  clubId: string;

  @ApiProperty({ example: 'Hackfest 2026' })
  @IsString()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsOptional()
  @MaxLength(5000)
  description?: string;

  // cap event capacity to prevent integer overflow or resource exhaustion
  @IsInt()
  @Min(1)
  @Max(100000)
  capacity: number;

  @ApiProperty({ example: '2026-04-01T10:00:00Z' })
  @IsDateString()
  startTime: string;

  @ApiProperty({ example: '2026-04-01T14:00:00Z' })
  @IsDateString()
  @IsAfter('startTime', { message: 'endTime must be after startTime' })
  endTime: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  venue?: string;

  // price must be > 0 (not 0 or negative)
  @IsNumber()
  @Min(0.01, { message: 'Price must be greater than 0 if set' })
  @IsOptional()
  price?: number;

  @IsUUID()
  @IsOptional()
  categoryId?: string;

  // slug uniqueness validated case-insensitively in service
  @IsString()
  @IsOptional()
  @MaxLength(200)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Slug can only contain lowercase letters, numbers, and hyphens',
  })
  deepLinkSlug?: string;

  @ApiProperty({
    required: false,
    description:
      'S3 URL returned from POST /upload/image. Must be a publicly accessible HTTPS URL. ' +
      'The server stores this URL and may render it to end users — private/internal addresses are rejected.',
    example: 'https://bucket.s3.ap-south-1.amazonaws.com/images/poster.jpg',
  })
  @IsOptional()
  @IsSafeHttpsUrl({
    message: 'posterUrl must be a valid, publicly accessible HTTPS URL.',
  })
  @MaxLength(2000)
  posterUrl?: string;

  @IsBoolean()
  @IsOptional()
  allowTeams?: boolean;

  // cap maximum team size and require min 2 when allowTeams is true
  @IsInt()
  @Min(2, { message: 'maxTeamSize must be at least 2 when allowTeams is true' })
  @Max(1000)
  @ValidateIf((obj: CreateEventDto) => obj.allowTeams === true)
  @IsOptional()
  maxTeamSize?: number;

  @IsEnum(EventStatus)
  @IsOptional()
  status?: EventStatus;

  /**
   * opt this event in to external/guest registrations.
   * Only takes effect if the college plan includes GUEST_ATTENDEES.
   * Added by migration 1774100000001-CreateGuestRegistrations.
   */
  @IsBoolean()
  @IsOptional()
  allowGuestRegistration?: boolean;
}
