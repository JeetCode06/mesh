import { organiserClubIds } from '../events/event-organisers';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThanOrEqual, MoreThan, Repository } from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { PaperworkKit } from './entities/paperwork-kit.entity';
import {
  EventPaperwork,
  OPEN_STATUSES,
  PaperworkStatus,
} from './entities/event-paperwork.entity';
import { KitItem, validateKitItems, validateLetter } from './paperwork-kit';
import {
  buildLetterContext,
  renderLetterPdf,
  renderLetterText,
} from './paperwork-letter';
import {
  AddPaperworkDto,
  SaveKitDto,
  UpdatePaperworkDto,
} from './dto/paperwork.dto';
import { Event, EventStatus } from '../events/entities/event.entity';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { assertModuleEnabled, ClubModule } from '../clubs/club-settings';
import { User } from '../users/entities/user.entity';
import { CollegesService } from '../colleges/colleges.service';
import { InboxService } from '../inbox/inbox.service';
import { ownPrivateFile } from '../upload/upload.service';

const DAY = 24 * 3600e3;
/** Remind when a signature is due within this window, or overdue. */
const REMIND_WITHIN = 2 * DAY;
/** At most one reminder per item in this period. */
const REMIND_EVERY = 20 * 3600e3;

/** Fields an assignee (not just the core team) may change. */
const ASSIGNEE_FIELDS = new Set(['status', 'notes', 'signed_scan_url']);

type Access = { membership: ClubMembership; organiser: boolean };

/** Copies an edit's plain fields onto the item. */
function applyItemChanges(item: EventPaperwork, dto: UpdatePaperworkDto) {
  if (dto.title !== undefined) item.title = dto.title.trim();
  if (dto.signer !== undefined) item.signer = dto.signer.trim();
  if (dto.mandatory !== undefined) item.mandatory = dto.mandatory;
  if (dto.due_at !== undefined) {
    item.due_at = dto.due_at ? new Date(dto.due_at) : null;
    item.last_reminded_at = null;
  }
  if (dto.notes !== undefined) item.notes = dto.notes?.trim() || null;
  if (dto.letter_template !== undefined) {
    item.letter_template = dto.letter_template
      ? validateLetter(dto.letter_template)
      : null;
  }
  if (dto.signed_scan_url !== undefined) {
    item.signed_scan_url = dto.signed_scan_url
      ? ownPrivateFile(dto.signed_scan_url)
      : null;
  }
  if (dto.status !== undefined && dto.status !== item.status) {
    item.status = dto.status;
    item.signed_at = dto.status === PaperworkStatus.SIGNED ? new Date() : null;
  }
}

@Injectable()
export class PaperworkService {
  constructor(
    @InjectRepository(PaperworkKit)
    private readonly kitRepo: Repository<PaperworkKit>,
    @InjectRepository(EventPaperwork)
    private readonly itemRepo: Repository<EventPaperwork>,
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly colleges: CollegesService,
    private readonly inbox: InboxService,
    @InjectPinoLogger(PaperworkService.name)
    private readonly logger: PinoLogger,
  ) {}

  // ── Kits ────────────────────────────────────────────────────────────────

  /** The college's starter kits plus the club's own. */
  async listKits(clubId: string, userId: string) {
    await this.assertOrganiser(clubId, userId);
    const own = await this.kitRepo.find({
      where: { club_id: clubId },
      order: { name: 'ASC' },
    });
    return {
      college: await this.collegeKits(clubId),
      club: own,
    };
  }

  async createKit(clubId: string, dto: SaveKitDto, userId: string) {
    await this.assertOrganiser(clubId, userId);
    return this.kitRepo.save(
      this.kitRepo.create({
        club_id: clubId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        items: validateKitItems(dto.items),
        is_shared: dto.is_shared ?? false,
        created_by: userId,
      }),
    );
  }

  async updateKit(kitId: string, dto: SaveKitDto, userId: string) {
    const kit = await this.kitRepo.findOne({ where: { id: kitId } });
    if (!kit) throw new NotFoundException('Kit not found');
    await this.assertOrganiser(kit.club_id, userId);
    kit.name = dto.name.trim();
    kit.description = dto.description?.trim() || null;
    kit.items = validateKitItems(dto.items);
    if (dto.is_shared !== undefined) kit.is_shared = dto.is_shared;
    return this.kitRepo.save(kit);
  }

  async deleteKit(kitId: string, userId: string) {
    const kit = await this.kitRepo.findOne({ where: { id: kitId } });
    if (!kit) throw new NotFoundException('Kit not found');
    await this.assertOrganiser(kit.club_id, userId);
    await this.kitRepo.delete({ id: kitId });
  }

  // ── An event's paperwork ────────────────────────────────────────────────

  /** Everything the event needs signed, with a readiness summary. Club members only. */
  async getForEvent(eventId: string, userId: string) {
    const event = await this.findEvent(eventId);
    const access = await this.eventAccess(event, userId);
    if (!access) {
      throw new ForbiddenException(
        'Only club members can see an event’s paperwork.',
      );
    }
    const items = await this.itemRepo.find({
      where: { event_id: eventId },
      relations: ['assignee'],
      order: { position: 'ASC', created_at: 'ASC' },
    });
    return {
      can_manage: access.organiser,
      summary: summarise(items),
      items: items.map(toView),
    };
  }

  /** Copies a kit's items onto the event, due the kit's lead time before the start. */
  async applyKit(eventId: string, kitId: string, userId: string) {
    const event = await this.findEvent(eventId, true);
    await this.assertEventOrganiser(event, userId);
    assertModuleEnabled(event.club?.settings, ClubModule.PAPERWORK);

    const items = await this.kitItems(kitId, event.club_id);
    const existing = await this.itemRepo.find({ where: { event_id: eventId } });
    const have = new Set(existing.map((i) => i.title.toLowerCase()));
    let position = existing.reduce((m, i) => Math.max(m, i.position), -1) + 1;

    const fresh = items
      .filter((i) => !have.has(i.title.toLowerCase())) // applying twice adds nothing
      .map((i) =>
        this.itemRepo.create({
          event_id: eventId,
          title: i.title,
          signer: i.signer,
          mandatory: i.mandatory,
          due_at: dueBefore(event.start_time, i.lead_days),
          letter_template: i.letter ?? null,
          position: position++,
        }),
      );
    if (fresh.length) await this.itemRepo.save(fresh);
    return this.getForEvent(eventId, userId);
  }

  async addItem(eventId: string, dto: AddPaperworkDto, userId: string) {
    const event = await this.findEvent(eventId, true);
    await this.assertEventOrganiser(event, userId);
    assertModuleEnabled(event.club?.settings, ClubModule.PAPERWORK);
    const [item] = validateKitItems([dto]);
    const last = await this.itemRepo.findOne({
      where: { event_id: eventId },
      order: { position: 'DESC' },
    });
    const saved = await this.itemRepo.save(
      this.itemRepo.create({
        event_id: eventId,
        title: item.title,
        signer: item.signer,
        mandatory: item.mandatory,
        due_at: dueBefore(event.start_time, item.lead_days),
        letter_template: item.letter ?? null,
        position: (last?.position ?? -1) + 1,
      }),
    );
    return toView(saved);
  }

  /** The core team can change anything; the assignee can move it along. */
  async updateItem(itemId: string, dto: UpdatePaperworkDto, userId: string) {
    const item = await this.findItem(itemId);
    const access = await this.eventAccess(item.event, userId);
    const isAssignee = item.assignee_id === userId;
    if (!access || (!access.organiser && !isAssignee)) {
      throw new ForbiddenException(
        'Only the core team or the assigned member can update this.',
      );
    }
    const fields = Object.keys(dto).filter(
      (k) => dto[k as keyof UpdatePaperworkDto] !== undefined,
    );
    if (!access.organiser && fields.some((f) => !ASSIGNEE_FIELDS.has(f))) {
      throw new ForbiddenException(
        'You can update the status, notes and signed copy.',
      );
    }

    applyItemChanges(item, dto);
    const newAssignee = await this.reassign(item, dto.assignee_id);

    await this.itemRepo.save(item);
    if (newAssignee && newAssignee !== userId) {
      void this.inbox.notify(newAssignee, {
        kind: 'paperwork_assigned',
        title: `You're getting "${item.title}" signed`,
        body: `For ${item.event.title}. Signed by: ${item.signer}.`,
        link: `/events/${item.event_id}`,
      });
    }
    const fresh = await this.findItem(itemId);
    return toView(fresh);
  }

  /**
   * Moves the item to someone else in an organising club. Returns the new
   * assignee to tell, if there is one.
   */
  private async reassign(
    item: EventPaperwork,
    assigneeId: string | null | undefined,
  ): Promise<string | null> {
    if (assigneeId === undefined || assigneeId === item.assignee_id) {
      return null;
    }
    if (assigneeId) {
      const member = await this.membershipRepo.exists({
        where: {
          club_id: In(
            await organiserClubIds(this.membershipRepo.manager, item.event),
          ),
          user_id: assigneeId,
        },
      });
      if (!member)
        throw new BadRequestException('Assign a member of the club.');
    }
    item.assignee_id = assigneeId;
    item.assignee = null;
    item.last_reminded_at = null;
    return assigneeId;
  }

  async removeItem(itemId: string, userId: string) {
    const item = await this.findItem(itemId);
    await this.assertEventOrganiser(item.event, userId);
    await this.itemRepo.delete({ id: itemId });
  }

  /** Fills in the item's letter and returns a printable PDF. */
  async letter(itemId: string, userId: string) {
    const item = await this.findItem(itemId);
    const access = await this.eventAccess(item.event, userId);
    if (!access || (!access.organiser && item.assignee_id !== userId)) {
      throw new ForbiddenException(
        'Only the core team or the assigned member can print this.',
      );
    }
    if (!item.letter_template) {
      throw new BadRequestException(
        'This item has no letter. Add one, or write your own.',
      );
    }
    const sender = await this.userRepo.findOne({
      where: { id: userId },
      select: { id: true, name: true, email: true, phone: true },
    });
    const config = await this.colleges.forClub(item.event.club_id);
    const ctx = buildLetterContext({
      college: {
        name: config.name,
        short_name: config.short_name,
        timezone: config.timezone,
      },
      club: { name: item.event.club?.name ?? '' },
      event: item.event,
      signer: item.signer,
      sender: {
        name: sender?.name ?? '',
        email: sender?.email ?? '',
        phone: sender?.phone ?? null,
        position:
          access.membership.position ?? roleName(access.membership.role),
      },
    });
    const pdf = await renderLetterPdf({
      text: renderLetterText(item.letter_template, ctx),
      today: ctx.today,
      signer: item.signer,
      title: `${item.title}: ${item.event.title}`,
      footer: `${item.title} · ${item.event.title} · prepared with Mesh`,
    });
    if (item.status === PaperworkStatus.NOT_STARTED) {
      await this.itemRepo.update(
        { id: item.id },
        { status: PaperworkStatus.LETTER_READY },
      );
    }
    return {
      pdf,
      filename: `${slug(item.title)}-${slug(item.event.title)}.pdf`,
    };
  }

  // ── Reminders ───────────────────────────────────────────────────────────

  /**
   * Hourly sweep: anything not yet signed that is due within two days (or
   * overdue) for an upcoming event gets a nudge, at most once a day.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async sendReminders(now = new Date()): Promise<number> {
    try {
      const due = await this.itemRepo.find({
        where: {
          status: In(OPEN_STATUSES),
          due_at: LessThanOrEqual(new Date(now.getTime() + REMIND_WITHIN)),
          event: {
            start_time: MoreThan(new Date(now.getTime() - DAY)),
            status: In([EventStatus.DRAFT, EventStatus.PUBLISHED]),
          },
        },
        relations: ['event'],
        take: 500,
      });
      const cutoff = now.getTime() - REMIND_EVERY;
      const pending = due.filter(
        (i) => !i.last_reminded_at || i.last_reminded_at.getTime() < cutoff,
      );

      for (const item of pending) {
        const overdue = item.due_at! < now;
        const to = item.assignee_id
          ? [item.assignee_id]
          : await this.organiserIds(item.event.club_id);
        await this.inbox.notify(to, {
          kind: 'paperwork_reminder',
          title: overdue
            ? `Overdue: "${item.title}" for ${item.event.title}`
            : `Due soon: "${item.title}" for ${item.event.title}`,
          body: `Needs signing by: ${item.signer}.`,
          link: item.assignee_id
            ? `/events/${item.event_id}`
            : `/manage/events/${item.event_id}?tab=paperwork`,
        });
        await this.itemRepo.update({ id: item.id }, { last_reminded_at: now });
      }
      return pending.length;
    } catch (err) {
      this.logger.error({ err }, 'Paperwork reminder sweep failed');
      return 0;
    }
  }

  // ── helpers ──

  /** The starter kits of the club's college. */
  private async collegeKits(clubId: string) {
    const { paperwork_kits } = await this.colleges.forClub(clubId);
    return (paperwork_kits ?? []).map((k, i) => ({
      id: `college:${i}`,
      name: k.name,
      description: k.description ?? null,
      items: k.items,
    }));
  }

  private async kitItems(kitId: string, clubId: string): Promise<KitItem[]> {
    if (kitId.startsWith('college:')) {
      const kit = (await this.collegeKits(clubId)).find((k) => k.id === kitId);
      if (!kit) throw new NotFoundException('Kit not found');
      return kit.items;
    }
    if (!/^[0-9a-f-]{36}$/i.test(kitId))
      throw new NotFoundException('Kit not found');
    const kit = await this.kitRepo.findOne({ where: { id: kitId } });
    // A club's own kits, or one another club has shared.
    if (!kit || (kit.club_id !== clubId && !kit.is_shared)) {
      throw new NotFoundException('Kit not found');
    }
    return kit.items;
  }

  private async findEvent(eventId: string, withClub = false) {
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: withClub ? ['club'] : [],
    });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async findItem(itemId: string) {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['event', 'event.club', 'assignee'],
    });
    if (!item || !item.event)
      throw new NotFoundException('Paperwork item not found');
    return item;
  }

  private async access(clubId: string, userId: string): Promise<Access | null> {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, deleted_at: IsNull() },
    });
    if (!membership) return null;
    return { membership, organiser: CORE_ROLES.includes(membership.role) };
  }

  /** Membership in the host or a co-host club, preferring a core-team role. */
  private async eventAccess(
    event: { id: string; club_id: string },
    userId: string,
  ): Promise<Access | null> {
    const clubIds = await organiserClubIds(this.membershipRepo.manager, event);
    const where = {
      club_id: In(clubIds),
      user_id: userId,
      deleted_at: IsNull(),
    };
    const core = await this.membershipRepo.findOne({
      where: { ...where, role: In(CORE_ROLES) },
    });
    if (core && CORE_ROLES.includes(core.role)) {
      return { membership: core, organiser: true };
    }
    const any = core ?? (await this.membershipRepo.findOne({ where }));
    return any ? { membership: any, organiser: false } : null;
  }

  private async assertEventOrganiser(
    event: { id: string; club_id: string },
    userId: string,
  ) {
    const access = await this.eventAccess(event, userId);
    if (!access?.organiser) {
      throw new ForbiddenException(
        'Only the organising clubs’ leads and core team can do this.',
      );
    }
    return access;
  }

  private async assertOrganiser(clubId: string, userId: string) {
    const access = await this.access(clubId, userId);
    if (!access?.organiser) {
      throw new ForbiddenException(
        'Only the club leads and core team can do this.',
      );
    }
    return access;
  }

  private async organiserIds(clubId: string): Promise<string[]> {
    const rows = await this.membershipRepo.find({
      where: { club_id: clubId, role: In(CORE_ROLES), deleted_at: IsNull() },
      select: { user_id: true },
    });
    return rows.map((r) => r.user_id);
  }
}

// ── pure helpers ──

export function dueBefore(start: Date, days: number): Date {
  return new Date(new Date(start).getTime() - days * DAY);
}

export function summarise(items: EventPaperwork[]) {
  const mandatory = items.filter((i) => i.mandatory);
  const now = Date.now();
  return {
    total: items.length,
    signed: items.filter((i) => i.status === PaperworkStatus.SIGNED).length,
    mandatory_total: mandatory.length,
    mandatory_signed: mandatory.filter(
      (i) => i.status === PaperworkStatus.SIGNED,
    ).length,
    overdue: items.filter(
      (i) =>
        i.status !== PaperworkStatus.SIGNED &&
        i.due_at &&
        i.due_at.getTime() < now,
    ).length,
  };
}

function toView(i: EventPaperwork) {
  return {
    id: i.id,
    event_id: i.event_id,
    title: i.title,
    signer: i.signer,
    mandatory: i.mandatory,
    status: i.status,
    due_at: i.due_at,
    has_letter: !!i.letter_template,
    letter_template: i.letter_template,
    signed_scan_url: i.signed_scan_url,
    notes: i.notes,
    signed_at: i.signed_at,
    position: i.position,
    assignee: i.assignee
      ? {
          id: i.assignee.id,
          name: i.assignee.name,
          avatar_url: i.assignee.avatar_url,
        }
      : null,
  };
}

function roleName(role: MembershipRole): string {
  return role === MembershipRole.LEAD
    ? 'Club lead'
    : role === MembershipRole.CORE
      ? 'Core team member'
      : 'Member';
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'letter'
  );
}
