jest.mock('../events/event-audience', () => ({
  ...jest.requireActual('../events/event-audience'),
  // Who may come is covered by the API suite; here everyone may.
  assertCanAttend: jest.fn().mockResolvedValue(undefined),
  canAttend: jest.fn().mockResolvedValue(true),
  audienceCollegeIds: jest.fn().mockResolvedValue(null),
}));
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { TeamsService } from './teams.service';
import { Team } from './entities/team.entity';
import { TeamMember, TeamMemberStatus } from './entities/team-member.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { InboxService } from '../inbox/inbox.service';

describe('TeamsService', () => {
  let service: TeamsService;
  let teams: Record<string, jest.Mock>;
  let members: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let registrations: Record<string, jest.Mock>;
  let inbox: { notify: jest.Mock };
  let inAnotherTeam: boolean;

  const event = {
    id: 'e1',
    title: 'Hackathon',
    allow_teams: true,
    max_team_size: 3,
  };

  beforeEach(async () => {
    inAnotherTeam = false;
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn(() => Promise.resolve(inAnotherTeam)),
      getOne: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      execute: jest.fn(),
    };
    teams = {
      save: jest.fn((v: object) => Promise.resolve({ id: 't1', ...v })),
      findOne: jest.fn(),
      delete: jest.fn(),
    };
    members = {
      save: jest.fn((v: object) => Promise.resolve(v)),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(1),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
    };
    events = { findOneBy: jest.fn().mockResolvedValue(event) };
    users = { findOne: jest.fn() };
    registrations = { update: jest.fn() };
    inbox = { notify: jest.fn() };

    const repoFor = (entity: unknown) =>
      ({
        [Team.name]: teams,
        [TeamMember.name]: members,
        [Event.name]: events,
        [Registration.name]: registrations,
      })[(entity as { name: string }).name];
    const manager = {
      getRepository: jest.fn(repoFor),
      createQueryBuilder: jest.fn(() => qb),
    };
    const dataSource = {
      manager,
      transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamsService,
        { provide: getRepositoryToken(Team), useValue: teams },
        { provide: getRepositoryToken(TeamMember), useValue: members },
        { provide: getRepositoryToken(Event), useValue: events },
        { provide: getRepositoryToken(User), useValue: users },
        { provide: InboxService, useValue: inbox },
        { provide: getDataSourceToken(), useValue: dataSource },
      ],
    }).compile();

    service = module.get(TeamsService);
  });

  describe('create', () => {
    it('makes the creator captain and links their ticket', async () => {
      await service.create('u1', 'e1', ' Byte Me ');
      expect(teams.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Byte Me', created_by: 'u1' }),
      );
      expect(members.save).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u1',
          status: TeamMemberStatus.ACCEPTED,
        }),
      );
      expect(registrations.update).toHaveBeenCalledWith(
        { user_id: 'u1', event_id: 'e1' },
        { team_id: 't1' },
      );
    });

    it('refuses individual-only events', async () => {
      events.findOneBy.mockResolvedValue({ ...event, allow_teams: false });
      await expect(service.create('u1', 'e1', 'T')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('refuses someone already in a team', async () => {
      inAnotherTeam = true;
      await expect(service.create('u1', 'e1', 'T')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('inviteMember', () => {
    const team = {
      id: 't1',
      name: 'Byte Me',
      event_id: 'e1',
      created_by: 'cap',
      event,
      captain: { name: 'Cap' },
      members: [
        { user_id: 'cap', status: TeamMemberStatus.ACCEPTED },
      ] as TeamMember[],
    };

    beforeEach(() => {
      teams.findOne.mockResolvedValue(team);
      users.findOne.mockResolvedValue({ id: 'u2', name: 'Ravi' });
    });

    it('invites by email and tells them', async () => {
      await service.inviteMember('cap', 't1', ' Ravi@NITC.ac.in ');
      expect(users.findOne).toHaveBeenCalledWith({
        where: { email: 'ravi@nitc.ac.in' },
      });
      expect(inbox.notify).toHaveBeenCalledWith(
        'u2',
        expect.objectContaining({ kind: 'team_invite', link: '/events/e1' }),
      );
    });

    it('only the captain invites', async () => {
      await expect(
        service.inviteMember('u9', 't1', 'ravi@nitc.ac.in'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('counts pending invites against the team size', async () => {
      teams.findOne.mockResolvedValue({
        ...team,
        members: [
          ...team.members,
          { user_id: 'a', status: TeamMemberStatus.PENDING },
          { user_id: 'b', status: TeamMemberStatus.PENDING },
        ],
      });
      await expect(
        service.inviteMember('cap', 't1', 'ravi@nitc.ac.in'),
      ).rejects.toThrow('at most 3');
    });

    it('explains when nobody has that email', async () => {
      users.findOne.mockResolvedValue(null);
      await expect(
        service.inviteMember('cap', 't1', 'ghost@nitc.ac.in'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('acceptInvite', () => {
    beforeEach(() => {
      members.findOne.mockResolvedValue({
        id: 'm2',
        team_id: 't1',
        user_id: 'u2',
        status: TeamMemberStatus.PENDING,
      });
      teams.findOne.mockResolvedValue({
        id: 't1',
        name: 'Byte Me',
        event_id: 'e1',
        created_by: 'cap',
      });
    });

    it('joins, links the ticket and tells the captain', async () => {
      await service.acceptInvite('m2', 'u2');
      expect(members.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: TeamMemberStatus.ACCEPTED }),
      );
      expect(registrations.update).toHaveBeenCalledWith(
        { user_id: 'u2', event_id: 'e1' },
        { team_id: 't1' },
      );
      expect(inbox.notify).toHaveBeenCalledWith(
        'cap',
        expect.objectContaining({ kind: 'team_joined' }),
      );
    });

    it('only the invitee can accept', async () => {
      await expect(service.acceptInvite('m2', 'u9')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses a full team', async () => {
      members.count.mockResolvedValue(3);
      await expect(service.acceptInvite('m2', 'u2')).rejects.toThrow(
        'now full',
      );
    });
  });

  describe('removeMember', () => {
    it('a captain leaving ends the team', async () => {
      members.findOne.mockResolvedValue({
        id: 'm1',
        user_id: 'cap',
        team_id: 't1',
        team: { created_by: 'cap' },
      });
      await service.removeMember('m1', 'cap');
      expect(teams.delete).toHaveBeenCalledWith({ id: 't1' });
    });

    it('others cannot remove people', async () => {
      members.findOne.mockResolvedValue({
        id: 'm2',
        user_id: 'u2',
        team_id: 't1',
        team: { created_by: 'cap' },
      });
      await expect(service.removeMember('m2', 'u3')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
