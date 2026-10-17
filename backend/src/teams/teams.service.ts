import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { Team } from './entities/team.entity';
import { TeamMember, TeamMemberStatus } from './entities/team-member.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { InboxService } from '../inbox/inbox.service';
import { assertCanAttend } from '../events/event-audience';

/** A team as its members see it. */
function toTeamView(team: Team, userId: string) {
  return {
    id: team.id,
    name: team.name,
    event_id: team.event_id,
    event: team.event
      ? {
          id: team.event.id,
          title: team.event.title,
          start_time: team.event.start_time,
          max_team_size: team.event.max_team_size,
        }
      : undefined,
    is_captain: team.created_by === userId,
    members: (team.members ?? [])
      .filter((m) => m.status !== TeamMemberStatus.REJECTED)
      .map((m) => ({
        id: m.id,
        user_id: m.user_id,
        status: m.status,
        is_captain: m.user_id === team.created_by,
        name: m.user?.name ?? null,
        avatar_url: m.user?.avatar_url ?? null,
      })),
  };
}

@Injectable()
export class TeamsService {
  constructor(
    @InjectRepository(Team) private readonly teamRepo: Repository<Team>,
    @InjectRepository(TeamMember)
    private readonly memberRepo: Repository<TeamMember>,
    @InjectRepository(Event) private readonly eventRepo: Repository<Event>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly inbox: InboxService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** Starts a team; the creator is its captain. */
  async create(userId: string, eventId: string, name: string) {
    const event = await this.eventRepo.findOneBy({ id: eventId });
    if (!event) throw new NotFoundException('Event not found');
    if (!event.allow_teams) {
      throw new BadRequestException('This event is for individuals only.');
    }
    await assertCanAttend(this.dataSource.manager, event, userId);
    await this.assertNotInAnotherTeam(this.dataSource.manager, userId, eventId);

    const team = await this.teamRepo.save({
      name: name.trim(),
      event_id: eventId,
      created_by: userId,
    });
    await this.memberRepo.save({
      team_id: team.id,
      user_id: userId,
      status: TeamMemberStatus.ACCEPTED,
    });
    await this.linkRegistration(
      this.dataSource.manager,
      userId,
      eventId,
      team.id,
    );
    return this.getMyTeamForEvent(userId, eventId);
  }

  /** The captain invites someone by their college email. */
  async inviteMember(captainId: string, teamId: string, emailToInvite: string) {
    const team = await this.teamRepo.findOne({
      where: { id: teamId },
      relations: ['members', 'event', 'captain'],
    });
    if (!team) throw new NotFoundException('Team not found');
    if (team.created_by !== captainId) {
      throw new ForbiddenException('Only the team captain can invite people.');
    }

    const active = team.members.filter(
      (m) => m.status !== TeamMemberStatus.REJECTED,
    ).length;
    if (active >= team.event.max_team_size) {
      throw new BadRequestException(
        `Teams for this event have at most ${team.event.max_team_size} people, counting pending invites.`,
      );
    }

    const invitee = await this.userRepo.findOne({
      where: { email: emailToInvite.trim().toLowerCase() },
    });
    if (!invitee) {
      throw new NotFoundException(
        'Nobody with that email has signed in to Mesh yet.',
      );
    }
    await this.assertNotInAnotherTeam(
      this.dataSource.manager,
      invitee.id,
      team.event_id,
      teamId,
    );

    const existing = team.members.find((m) => m.user_id === invitee.id);
    if (existing?.status === TeamMemberStatus.ACCEPTED) {
      throw new BadRequestException('They are already in this team.');
    }
    if (existing?.status === TeamMemberStatus.PENDING) {
      throw new BadRequestException('They already have an invite.');
    }
    if (existing) {
      existing.status = TeamMemberStatus.PENDING;
      await this.memberRepo.save(existing);
    } else {
      await this.memberRepo.save({
        team_id: team.id,
        user_id: invitee.id,
        status: TeamMemberStatus.PENDING,
      });
    }

    void this.inbox.notify(invitee.id, {
      kind: 'team_invite',
      title: `${team.captain?.name ?? 'Someone'} invited you to ${team.name}`,
      body: `A team for ${team.event.title}.`,
      link: `/events/${team.event_id}`,
    });
    return { message: `Invite sent to ${invitee.name}.` };
  }

  async acceptInvite(memberId: string, currentUserId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const memberRepo = manager.getRepository(TeamMember);
      const member = await memberRepo.findOne({ where: { id: memberId } });
      if (!member) throw new NotFoundException('Invite not found');
      if (member.user_id !== currentUserId) {
        throw new ForbiddenException('You can only answer your own invites.');
      }
      if (member.status !== TeamMemberStatus.PENDING) {
        throw new BadRequestException('This invite is no longer open.');
      }

      const team = await manager.getRepository(Team).findOne({
        where: { id: member.team_id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!team) throw new NotFoundException('Team not found');
      const event = await manager
        .getRepository(Event)
        .findOneBy({ id: team.event_id });
      // Teammates must be able to come too.
      if (event) await assertCanAttend(manager, event, currentUserId);
      const accepted = await memberRepo.count({
        where: { team_id: team.id, status: TeamMemberStatus.ACCEPTED },
      });
      if (event && accepted >= event.max_team_size) {
        throw new BadRequestException('This team is now full.');
      }
      await this.assertNotInAnotherTeam(
        manager,
        currentUserId,
        team.event_id,
        team.id,
      );

      member.status = TeamMemberStatus.ACCEPTED;
      await memberRepo.save(member);

      // Joining one team turns down the other invites for the same event.
      await manager
        .createQueryBuilder()
        .update(TeamMember)
        .set({ status: TeamMemberStatus.REJECTED })
        .where('user_id = :uid', { uid: currentUserId })
        .andWhere('status = :pending', { pending: TeamMemberStatus.PENDING })
        .andWhere(
          'team_id IN (SELECT id FROM teams WHERE event_id = :eid AND id != :tid)',
          { eid: team.event_id, tid: team.id },
        )
        .execute();

      await this.linkRegistration(
        manager,
        currentUserId,
        team.event_id,
        team.id,
      );
      return team;
    });

    void this.inbox.notify(result.created_by, {
      kind: 'team_joined',
      title: `Someone joined ${result.name}`,
      link: `/events/${result.event_id}`,
    });
    return { message: 'You have joined the team.' };
  }

  async rejectInvite(memberId: string, currentUserId: string) {
    const member = await this.memberRepo.findOne({ where: { id: memberId } });
    if (!member) throw new NotFoundException('Invite not found');
    if (member.user_id !== currentUserId) {
      throw new ForbiddenException('You can only answer your own invites.');
    }
    if (member.status !== TeamMemberStatus.PENDING) {
      throw new BadRequestException('This invite is no longer open.');
    }
    member.status = TeamMemberStatus.REJECTED;
    await this.memberRepo.save(member);
    return { message: 'Invite declined.' };
  }

  /**
   * Leaving a team, or the captain removing someone. A captain leaving ends
   * the team for everyone.
   */
  async removeMember(memberId: string, currentUserId: string) {
    const member = await this.memberRepo.findOne({
      where: { id: memberId },
      relations: ['team'],
    });
    if (!member) throw new NotFoundException('Team member not found');
    const isCaptain = member.team.created_by === currentUserId;
    if (member.user_id !== currentUserId && !isCaptain) {
      throw new ForbiddenException('Only the captain can remove people.');
    }

    await this.dataSource.transaction(async (manager) => {
      if (member.user_id === member.team.created_by) {
        await manager
          .getRepository(Registration)
          .update({ team_id: member.team_id }, { team_id: null });
        await manager.getRepository(Team).delete({ id: member.team_id });
        return;
      }
      await manager.getRepository(TeamMember).delete({ id: memberId });
      await manager
        .getRepository(Registration)
        .update(
          { team_id: member.team_id, user_id: member.user_id },
          { team_id: null },
        );
    });
    return { message: 'Done.' };
  }

  async getMyTeams(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { user_id: userId, status: TeamMemberStatus.ACCEPTED },
      relations: ['team', 'team.event', 'team.members', 'team.members.user'],
    });
    return memberships.map((m) => toTeamView(m.team, userId));
  }

  /** The caller's team for one event, or null. */
  async getMyTeamForEvent(userId: string, eventId: string) {
    const member = await this.memberRepo
      .createQueryBuilder('tm')
      .innerJoin('tm.team', 't')
      .where('tm.user_id = :userId', { userId })
      .andWhere('t.event_id = :eventId', { eventId })
      .andWhere('tm.status = :status', { status: TeamMemberStatus.ACCEPTED })
      .getOne();
    if (!member) return null;
    const team = await this.teamRepo.findOne({
      where: { id: member.team_id },
      relations: ['event', 'members', 'members.user'],
    });
    return team ? toTeamView(team, userId) : null;
  }

  async getMyPendingInvites(userId: string) {
    const pending = await this.memberRepo.find({
      where: { user_id: userId, status: TeamMemberStatus.PENDING },
      relations: ['team', 'team.event', 'team.captain'],
    });
    return pending.map((m) => ({
      invite_id: m.id,
      team: {
        id: m.team.id,
        name: m.team.name,
        event_id: m.team.event_id,
        event_title: m.team.event?.title ?? null,
      },
      invited_by: m.team.captain?.name ?? 'Unknown',
    }));
  }

  // ── helpers ──

  /** A person can be in only one team per event. Pending invites don't count. */
  private async assertNotInAnotherTeam(
    manager: EntityManager,
    userId: string,
    eventId: string,
    excludeTeamId?: string,
  ): Promise<void> {
    const qb = manager
      .getRepository(TeamMember)
      .createQueryBuilder('tm')
      .innerJoin('tm.team', 't')
      .where('tm.user_id = :userId', { userId })
      .andWhere('t.event_id = :eventId', { eventId })
      .andWhere('tm.status = :status', { status: TeamMemberStatus.ACCEPTED });
    if (excludeTeamId) {
      qb.andWhere('t.id != :excludeTeamId', { excludeTeamId });
    }
    if (await qb.getExists()) {
      throw new ConflictException('Already in a team for this event.');
    }
  }

  /** If the person already registered, their ticket now belongs to the team. */
  private async linkRegistration(
    manager: EntityManager,
    userId: string,
    eventId: string,
    teamId: string,
  ) {
    await manager
      .getRepository(Registration)
      .update({ user_id: userId, event_id: eventId }, { team_id: teamId });
  }
}
