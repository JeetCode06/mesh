import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import {
  LibraryTemplate,
  LibraryUse,
  TemplateKind,
} from './entities/library-template.entity';
import {
  LibraryQueryDto,
  PublishTemplateDto,
  UseTemplateDto,
} from './dto/library.dto';
import { validateForm } from '../common/forms/form';
import { validateKitItems } from '../paperwork/paperwork-kit';
import { PaperworkKit } from '../paperwork/entities/paperwork-kit.entity';
import { CertificateTemplate } from '../certificates/entities/certificate-template.entity';
import { Event } from '../events/entities/event.entity';
import { isEventOrganiser } from '../events/event-organisers';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';
import { UploadService } from '../upload/upload.service';

/** What an event format carries: everything about an event except when and where. */
const FORMAT_FIELDS = [
  'description',
  'capacity',
  'price',
  'is_online',
  'visibility',
  'requires_approval',
  'allow_teams',
  'max_team_size',
  'registration_form',
  'category_id',
] as const;

/**
 * The shared template library. A club publishes a copy of something it made
 * (a registration form, a paperwork kit, a certificate design, an event
 * format); any club can reuse it. Copies are independent of the original.
 */
@Injectable()
export class LibraryService {
  constructor(
    @InjectRepository(LibraryTemplate)
    private readonly templateRepo: Repository<LibraryTemplate>,
    @InjectRepository(LibraryUse)
    private readonly useRepo: Repository<LibraryUse>,
    @InjectRepository(PaperworkKit)
    private readonly kitRepo: Repository<PaperworkKit>,
    @InjectRepository(CertificateTemplate)
    private readonly certRepo: Repository<CertificateTemplate>,
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    private readonly uploads: UploadService,
  ) {}

  async list(q: LibraryQueryDto) {
    const qb = this.templateRepo
      .createQueryBuilder('t')
      .innerJoinAndSelect('t.club', 'club')
      .addSelect(
        (sub) =>
          sub
            .select('COUNT(*)')
            .from(LibraryUse, 'u')
            .where('u.template_id = t.id')
            .andWhere('u.club_id <> t.club_id'),
        'uses',
      )
      .orderBy('t.created_at', 'DESC')
      .take(200);
    if (q.kind) qb.andWhere('t.kind = :kind', { kind: q.kind });
    if (q.q?.trim()) {
      qb.andWhere(
        '(t.name ILIKE :q OR t.description ILIKE :q OR club.name ILIKE :q)',
        {
          q: `%${q.q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`,
        },
      );
    }
    const { entities, raw } = await qb.getRawAndEntities<{ uses: string }>();
    return Promise.all(
      entities.map(async (t, i) => ({
        ...(await this.view(t)),
        used_by_clubs: Number(raw[i]?.uses ?? 0),
      })),
    );
  }

  async get(id: string) {
    const t = await this.find(id);
    const uses = await this.useRepo
      .createQueryBuilder('u')
      .where('u.template_id = :id AND u.club_id <> :club', {
        id,
        club: t.club_id,
      })
      .getCount();
    return { ...(await this.view(t, true)), used_by_clubs: uses };
  }

  async publish(clubId: string, dto: PublishTemplateDto, userId: string) {
    await this.assertCore(clubId, userId);
    const content = await this.contentFor(clubId, dto, userId);
    const saved = await this.templateRepo.save(
      this.templateRepo.create({
        kind: dto.kind,
        club_id: clubId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        content,
        created_by: userId,
      }),
    );
    return this.get(saved.id);
  }

  async remove(id: string, userId: string) {
    const t = await this.find(id);
    await this.assertCore(
      t.club_id,
      userId,
      'Only the club that shared it can take it down.',
    );
    await this.templateRepo.delete({ id });
  }

  /** Puts a template to work for a club, and counts the club as a user. */
  async use(id: string, dto: UseTemplateDto, userId: string) {
    const t = await this.find(id);
    await this.assertCore(dto.club_id, userId);
    let result: Record<string, unknown>;

    switch (t.kind) {
      case 'form': {
        const questions = validateForm(t.content.questions);
        if (dto.event_id) {
          const event = await this.organisedEvent(dto.event_id, userId);
          await this.eventRepo.update(
            { id: event.id },
            { registration_form: questions },
          );
        }
        result = { questions };
        break;
      }
      case 'paperwork_kit': {
        const kit = await this.kitRepo.save(
          this.kitRepo.create({
            club_id: dto.club_id,
            name: t.name,
            description: t.description,
            items: validateKitItems(t.content.items),
            created_by: userId,
          }),
        );
        result = { kit_id: kit.id };
        break;
      }
      case 'certificate': {
        if (!dto.event_id)
          throw new BadRequestException(
            'Choose the event to use this design for.',
          );
        const event = await this.organisedEvent(dto.event_id, userId);
        const c = t.content as {
          image_url: string;
          width: number;
          height: number;
          fields: CertificateTemplate['fields'];
        };
        const existing = await this.certRepo.findOne({
          where: { event: { id: event.id } },
        });
        const row =
          existing ??
          this.certRepo.create({ event: { id: event.id } as Event });
        Object.assign(row, {
          template_image_url: c.image_url,
          template_width: c.width,
          template_height: c.height,
          fields: c.fields,
        });
        await this.certRepo.save(row);
        result = { event_id: event.id };
        break;
      }
      case 'event_format':
        result = { format: t.content };
        break;
    }

    await this.useRepo.upsert(
      {
        template_id: t.id,
        club_id: dto.club_id,
        used_by: userId,
        used_at: new Date(),
      },
      ['template_id', 'club_id'],
    );
    return result;
  }

  // ── helpers ──

  private async contentFor(
    clubId: string,
    dto: PublishTemplateDto,
    userId: string,
  ) {
    switch (dto.kind) {
      case 'form': {
        const questions = validateForm(dto.questions);
        if (!questions.length)
          throw new BadRequestException('The form has no questions.');
        return { questions };
      }
      case 'paperwork_kit': {
        if (!dto.kit_id)
          throw new BadRequestException('Choose the kit to share.');
        const kit = await this.kitRepo.findOne({
          where: { id: dto.kit_id, club_id: clubId },
        });
        if (!kit) throw new NotFoundException('Your club has no such kit.');
        return { items: validateKitItems(kit.items) };
      }
      case 'certificate': {
        if (!dto.event_id)
          throw new BadRequestException(
            'Choose the event whose design to share.',
          );
        const event = await this.organisedEvent(dto.event_id, userId);
        const cert = await this.certRepo.findOne({
          where: { event: { id: event.id } },
        });
        if (!cert)
          throw new NotFoundException(
            'That event has no certificate design yet.',
          );
        return {
          image_url: cert.template_image_url,
          width: cert.template_width,
          height: cert.template_height,
          fields: cert.fields,
        };
      }
      case 'event_format': {
        if (!dto.event_id)
          throw new BadRequestException(
            'Choose the event to share as a format.',
          );
        const event = await this.organisedEvent(dto.event_id, userId);
        const minutes = Math.round(
          (event.end_time.getTime() - event.start_time.getTime()) / 60000,
        );
        const content: Record<string, unknown> = { duration_minutes: minutes };
        for (const f of FORMAT_FIELDS) content[f] = event[f] ?? null;
        return content;
      }
    }
  }

  /** What a template looks like to someone browsing; certificate previews are signed links. */
  private async view(t: LibraryTemplate, full = false) {
    const c = t.content;
    let summary: string;
    let preview_url: string | null = null;
    switch (t.kind) {
      case 'form':
        summary = count((c.questions as unknown[]).length, 'question');
        break;
      case 'paperwork_kit':
        summary = count((c.items as unknown[]).length, 'item');
        break;
      case 'certificate':
        summary = count((c.fields as unknown[]).length, 'field');
        preview_url = await this.uploads
          .getSignedUrl(c.image_url as string, 3600)
          .catch(() => null);
        break;
      case 'event_format': {
        const bits = [
          Number(c.price) > 0 ? `₹${Number(c.price)}` : 'free',
          c.allow_teams ? `teams of ${String(c.max_team_size)}` : null,
          c.requires_approval ? 'approval' : null,
          c.duration_minutes ? hours(Number(c.duration_minutes)) : null,
        ];
        summary = bits.filter(Boolean).join(' · ');
        break;
      }
    }
    return {
      id: t.id,
      kind: t.kind,
      name: t.name,
      description: t.description,
      club: t.club ? { id: t.club.id, name: t.club.name } : null,
      created_at: t.created_at,
      summary,
      preview_url,
      ...(full
        ? {
            content:
              t.kind === 'certificate' ? { ...c, image_url: undefined } : c,
          }
        : {}),
    };
  }

  private async find(id: string) {
    const t = await this.templateRepo.findOne({
      where: { id },
      relations: ['club'],
    });
    if (!t) throw new NotFoundException('Template not found');
    return t;
  }

  private async organisedEvent(eventId: string, userId: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    if (!(await isEventOrganiser(this.eventRepo.manager, event, userId))) {
      throw new ForbiddenException('You don’t organise that event.');
    }
    return event;
  }

  private async assertCore(
    clubId: string,
    userId: string,
    message = 'Only the club’s leads and core team can do this.',
  ) {
    const ok = await this.membershipRepo.exists({
      where: {
        club_id: clubId,
        user_id: userId,
        role: In(CORE_ROLES),
        deleted_at: IsNull(),
      },
    });
    if (!ok) throw new ForbiddenException(message);
  }
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const hours = (m: number) =>
  m % 60 === 0 ? `${m / 60} h` : `${(m / 60).toFixed(1)} h`;

export type { TemplateKind };
