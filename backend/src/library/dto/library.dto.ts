import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  TEMPLATE_KINDS,
  type TemplateKind,
} from '../entities/library-template.entity';

export class LibraryQueryDto {
  @IsOptional()
  @IsIn(TEMPLATE_KINDS)
  kind?: TemplateKind;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/**
 * Publish to the library. What it's made from depends on the kind:
 * a form from `questions`, a paperwork kit from `kit_id`, a certificate
 * design or event format from `event_id`.
 */
export class PublishTemplateDto {
  @IsIn(TEMPLATE_KINDS)
  kind!: TemplateKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsArray()
  questions?: unknown[];

  @IsOptional()
  @IsUUID()
  kit_id?: string;

  @IsOptional()
  @IsUUID()
  event_id?: string;
}

export class UseTemplateDto {
  /** The club using it (for kits: where the copy goes). */
  @IsUUID()
  club_id!: string;

  /** For certificate designs and forms: the event to apply it to. */
  @IsOptional()
  @IsUUID()
  event_id?: string;
}
