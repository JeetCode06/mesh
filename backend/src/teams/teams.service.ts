import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Team } from './entities/team.entity';
import { TeamMember, TeamMemberStatus } from './entities/team-member.entity';
import { Event } from '../events/entities/event.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

@Injectable()
export class TeamsService {
  constructor(
    @InjectRepository(Team) private teamRepo: Repository<Team>,
    @InjectRepository(TeamMember) private memberRepo: Repository<TeamMember>,
    @InjectRepository(Event) private eventRepo: Repository<Event>,
    private usersService: UsersService,
    private firebaseService: FirebaseService,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  async create(userId: string, eventId: string, name: string): Promise<Team> {
    const event = await this.eventRepo.findOneBy({ id: eventId });
    if (!event) throw new NotFoundException('Event not found');
    if (!event.allow_teams)
      throw new BadRequestException('This event is for individuals only');

    const existingTeam = await this.teamRepo.findOne({
      where: { created_by: userId, event_id: eventId },
    });
    if (existingTeam)
      throw new BadRequestException('You already have a team for this event');

    // check if user is already in another team for this event
    await this.assertNotInAnotherTeam(userId, eventId);

    const team = await this.teamRepo.save({
      name,
      event_id: eventId,
      created_by: userId,
    });
    await this.memberRepo.save({
      team_id: team.id,
      user_id: userId,
      status: TeamMemberStatus.ACCEPTED,
    });
    return team;
  }

  async inviteMember(captainId: string, teamId: string, emailToInvite: string) {
    const team = await this.teamRepo.findOne({
      where: { id: teamId },
      relations: ['members'],
    });
    if (!team) throw new NotFoundException('Team not found');
    if (team.created_by !== captainId) {
      throw new ForbiddenException('Only the team captain can invite members');
    }

    const event = await this.eventRepo.findOneBy({ id: team.event_id });
    if (!event) throw new NotFoundException('Event not found');

    const acceptedCount = team.members.filter(
      (m) => m.status === TeamMemberStatus.ACCEPTED,
    ).length;
    if (acceptedCount >= event.max_team_size) {
      throw new BadRequestException('Team is full');
    }

    const userToInvite = await this.usersService.findByEmail(emailToInvite);
    if (!userToInvite)
      throw new NotFoundException(`User ${emailToInvite} not found`);

    // check if invited user is already in another team for this event
    await this.assertNotInAnotherTeam(userToInvite.id, team.event_id, teamId);

    const captain = await this.usersService.findOne(captainId);

    const existingMembership = team.members.find(
      (m) => m.user_id === userToInvite.id,
    );
    if (existingMembership) {
      if (existingMembership.status === TeamMemberStatus.ACCEPTED) {
        throw new BadRequestException('User is already in this team');
      }
      if (existingMembership.status === TeamMemberStatus.PENDING) {
        throw new BadRequestException('User already has a pending invite');
      }
      existingMembership.status = TeamMemberStatus.PENDING;
      await this.memberRepo.save(existingMembership);

      // Notify on re-invite
      this.notifyUser(
        userToInvite.id,
        `Team invite from ${captain?.name ?? 'your captain'} 👥`,
        `You've been re-invited to join ${team.name} for ${event.title}`,
        { teamId: team.id, eventId: event.id },
      );

      return { message: `Invite re-sent to ${userToInvite.name}` };
    }

    await this.memberRepo.save({
      team_id: team.id,
      user_id: userToInvite.id,
      status: TeamMemberStatus.PENDING,
    });

    // Notify invited user
    this.notifyUser(
      userToInvite.id,
      `Team invite from ${captain?.name ?? 'your captain'} 👥`,
      `You've been invited to join ${team.name} for ${event.title}`,
      { teamId: team.id, eventId: event.id },
    );

    return { message: `Invite sent to ${userToInvite.name}` };
  }

  async acceptInvite(memberId: string, currentUserId: string) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const memberRepo = queryRunner.manager.getRepository(TeamMember);
      const teamRepo = queryRunner.manager.getRepository(Team);
      const eventRepo = queryRunner.manager.getRepository(Event);

      const member = await memberRepo.findOne({
        where: { id: memberId },
        relations: ['team'],
      });
      if (!member) throw new NotFoundException('Invite not found');
      if (member.user_id !== currentUserId) {
        throw new ForbiddenException('You can only accept your own invites');
      }
      if (member.status === TeamMemberStatus.ACCEPTED)
        throw new BadRequestException('Already a member');
      if (member.status === TeamMemberStatus.REJECTED)
        throw new BadRequestException('Invite was already rejected');

      // Lock the team row
      const team = await teamRepo.findOne({
        where: { id: member.team_id },
        lock: { mode: 'pessimistic_write' },
        relations: ['members'],
      });
      if (!team) throw new NotFoundException('Team not found');

      const event = await eventRepo.findOneBy({ id: team.event_id });
      const acceptedCount = team.members.filter(
        (m) => m.status === TeamMemberStatus.ACCEPTED,
      ).length;
      if (event && acceptedCount >= event.max_team_size) {
        throw new BadRequestException('Team is now full');
      }

      // re-check at accept time within the transaction
      await this.assertNotInAnotherTeam(currentUserId, team.event_id, team.id);

      member.status = TeamMemberStatus.ACCEPTED;
      await memberRepo.save(member);
      await queryRunner.commitTransaction();
      return { message: 'You have joined the team!' };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  async rejectInvite(memberId: string, currentUserId: string) {
    const member = await this.memberRepo.findOne({ where: { id: memberId } });
    if (!member) throw new NotFoundException('Invite not found');
    if (member.user_id !== currentUserId) {
      throw new ForbiddenException('You can only reject your own invites');
    }
    if (member.status !== TeamMemberStatus.PENDING)
      throw new BadRequestException('Invite is no longer pending');
    member.status = TeamMemberStatus.REJECTED;
    await this.memberRepo.save(member);
    return { message: 'Invite rejected' };
  }

  async getMyTeams(userId: string) {
    const memberships = await this.memberRepo.find({
      where: { user_id: userId, status: TeamMemberStatus.ACCEPTED },
      relations: ['team', 'team.event', 'team.members', 'team.members.user'],
    });
    return memberships.map((m) => ({
      ...m.team,
      my_role: m.team.created_by === userId ? 'captain' : 'member',
    }));
  }

  async getMyPendingInvites(userId: string) {
    const pendingInvites = await this.memberRepo.find({
      where: { user_id: userId, status: TeamMemberStatus.PENDING },
      relations: ['team', 'team.event', 'team.captain'],
    });
    return pendingInvites.map((m) => ({
      invite_id: m.id,
      team: m.team,
      invited_by: m.team.captain?.name ?? 'Unknown',
    }));
  }

  // ── prevent user from being in multiple teams for same event ──

  private async assertNotInAnotherTeam(
    userId: string,
    eventId: string,
    excludeTeamId?: string,
  ): Promise<void> {
    const qb = this.memberRepo
      .createQueryBuilder('tm')
      .innerJoin('tm.team', 't')
      .where('tm.user_id = :userId', { userId })
      .andWhere('t.event_id = :eventId', { eventId })
      .andWhere('tm.status IN (:...statuses)', {
        statuses: [TeamMemberStatus.ACCEPTED, TeamMemberStatus.PENDING],
      });

    if (excludeTeamId) {
      qb.andWhere('t.id != :excludeTeamId', { excludeTeamId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw new ConflictException(
        'User is already a member of another team for this event.',
      );
    }
  }

  // Fire and forget
  private notifyUser(
    userId: string,
    title: string,
    body: string,
    data: Record<string, string>,
  ): void {
    this.usersService
      .getFcmToken(userId)
      .then((token) => {
        if (token) this.firebaseService.sendToDevice(token, title, body, data);
      })
      .catch(() => {
        /* silent */
      });
  }
}
