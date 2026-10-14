import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { Event } from './entities/event.entity';
import { EventCohost } from './entities/event-cohost.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';

/**
 * Clubs running an event together. The host's core team invites another
 * club; once that club's core team accepts, they organise the event too
 * (registrants, check-in, polls, volunteers, paperwork, certificates).
 * Money stays with the host.
 */
@Injectable()
export class CohostsService {
  constructor(
    @InjectRepository(EventCohost)
    private readonly cohostRepo: Repository<EventCohost>,
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(Club)
    private readonly clubRepo: Repository<Club>,
    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,
    private readonly inbox: InboxService,
  ) {}

  /** Who runs this event, as the viewer may see it, and what they can do. */
  async list(eventId: string, userId: string) {
    const event = await this.findEvent(eventId);
    const myCoreClubs = await this.coreClubIds(userId);
    const isHost = myCoreClubs.includes(event.club_id);
    const rows = await this.cohostRepo.find({
      where: { event_id: eventId },
      relations: ['club'],
      order: { created_at: 'ASC' },
    });
    const visible = rows.filter(
      (r) =>
        r.club &&
        (isHost || r.status === 'accepted' || myCoreClubs.includes(r.club_id)),
    );
    return {
      can_invite: isHost,
      cohosts: visible.map((r) => ({
        club: {
          id: r.club.id,
          name: r.club.name,
          logo_url: r.club.logo_url ?? null,
        },
        status: r.status,
        /** The viewer is on this club's core team and can answer or leave. */
        mine: myCoreClubs.includes(r.club_id),
      })),
    };
  }

  async invite(eventId: string, clubId: string, userId: string) {
    const event = await this.findEvent(eventId);
    await this.assertCore(
      event.club_id,
      userId,
      'Only the host club’s core team can invite co-hosts.',
    );
    if (clubId === event.club_id) {
      throw new BadRequestException('That club is already hosting.');
    }
    const club = await this.clubRepo.findOne({ where: { id: clubId } });
    if (!club) throw new NotFoundException('Club not found');
    const existing = await this.cohostRepo.findOne({
      where: { event_id: eventId, club_id: clubId },
    });
    if (existing) {
      throw new ConflictException(
        existing.status === 'accepted'
          ? 'They already co-host this event.'
          : 'They already have an invitation.',
      );
    }
    await this.cohostRepo.save(
      this.cohostRepo.create({
        event_id: eventId,
        club_id: clubId,
        invited_by: userId,
      }),
    );
    const host = await this.clubRepo.findOne({ where: { id: event.club_id } });
    void this.inbox.notify(await this.coreOf(clubId), {
      kind: 'cohost_invite',
      title: `${host?.name ?? 'A club'} invited ${club.name} to co-host`,
      body: event.title,
      link: `/events/${eventId}`,
    });
    return this.list(eventId, userId);
  }

  async accept(eventId: string, clubId: string, userId: string) {
    const invite = await this.cohostRepo.findOne({
      where: { event_id: eventId, club_id: clubId },
    });
    if (!invite) throw new NotFoundException('No invitation for that club.');
    await this.assertCore(
      clubId,
      userId,
      'Only that club’s core team can accept.',
    );
    if (invite.status !== 'accepted') {
      invite.status = 'accepted';
      invite.responded_at = new Date();
      await this.cohostRepo.save(invite);
      const event = await this.findEvent(eventId);
      const club = await this.clubRepo.findOne({ where: { id: clubId } });
      void this.inbox.notify(await this.coreOf(event.club_id), {
        kind: 'cohost_accepted',
        title: `${club?.name ?? 'A club'} is co-hosting ${event.title}`,
        link: `/manage/events/${eventId}`,
      });
    }
    return this.list(eventId, userId);
  }

  /** The host removes a co-host, or the invited club declines or leaves. */
  async remove(eventId: string, clubId: string, userId: string) {
    const event = await this.findEvent(eventId);
    const invite = await this.cohostRepo.findOne({
      where: { event_id: eventId, club_id: clubId },
    });
    if (!invite) throw new NotFoundException('That club isn’t co-hosting.');
    const mine = await this.coreClubIds(userId);
    if (!mine.includes(event.club_id) && !mine.includes(clubId)) {
      throw new ForbiddenException(
        'Only the host or that club’s core team can do this.',
      );
    }
    await this.cohostRepo.delete({ id: invite.id });
    return this.list(eventId, userId);
  }

  /** Invitations waiting for clubs where this person is core team. */
  async pendingForUser(userId: string) {
    const clubIds = await this.coreClubIds(userId);
    if (!clubIds.length) return [];
    const rows = await this.cohostRepo.find({
      where: { club_id: In(clubIds), status: 'invited' },
      relations: ['club', 'event', 'event.club'],
      order: { created_at: 'DESC' },
    });
    return rows
      .filter((r) => r.event && r.club)
      .map((r) => ({
        event: {
          id: r.event.id,
          title: r.event.title,
          start_time: r.event.start_time,
        },
        host: r.event.club
          ? { id: r.event.club.id, name: r.event.club.name }
          : null,
        club: { id: r.club.id, name: r.club.name },
      }));
  }

  // ── helpers ──

  private async findEvent(eventId: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async coreClubIds(userId: string): Promise<string[]> {
    const rows = await this.membershipRepo.find({
      where: { user_id: userId, role: In(CORE_ROLES), deleted_at: IsNull() },
      select: { club_id: true },
    });
    return rows.map((r) => r.club_id);
  }

  private async coreOf(clubId: string): Promise<string[]> {
    const rows = await this.membershipRepo.find({
      where: { club_id: clubId, role: In(CORE_ROLES), deleted_at: IsNull() },
      select: { user_id: true },
    });
    return rows.map((r) => r.user_id);
  }

  private async assertCore(clubId: string, userId: string, message: string) {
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
