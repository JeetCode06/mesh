import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateAnnouncementDto } from './create-announcement.dto';

export class UpdateAnnouncementDto extends PartialType(
  OmitType(CreateAnnouncementDto, ['club_id'] as const),
) {}
