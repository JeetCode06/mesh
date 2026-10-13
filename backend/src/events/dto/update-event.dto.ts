import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateEventDto } from './create-event.dto';

// clubId excluded from updates — you can't move an event to a different club
export class UpdateEventDto extends PartialType(
  OmitType(CreateEventDto, ['clubId'] as const),
) {}
