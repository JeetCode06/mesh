import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken, getDataSourceToken } from '@nestjs/typeorm';
import { TeamsService } from './teams.service';
import { Team } from './entities/team.entity';
import { TeamMember } from './entities/team-member.entity';
import { Event } from '../events/entities/event.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

describe('TeamsService', () => {
  let service: TeamsService;
  let mockTeamRepo: any;
  let mockMemberRepo: any;
  let mockEventRepo: any;
  let mockUsersService: any;
  let mockFirebaseService: any;
  let mockDataSource: any;

  beforeEach(async () => {
    mockTeamRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
    };

    mockMemberRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
        getOne: jest.fn().mockResolvedValue(null),
      }),
    };

    mockEventRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', allow_teams: true }),
      findOneBy: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', allow_teams: true }),
    };

    mockUsersService = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1', name: 'Test User' }),
      findByEmail: jest
        .fn()
        .mockResolvedValue({ id: 'user-2', name: 'Invited User' }),
      getFcmToken: jest.fn().mockResolvedValue('fcm-token-1'),
    };

    mockFirebaseService = {
      sendToDevice: jest.fn(),
    };

    const mockQueryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager: {
        findOne: jest.fn().mockResolvedValue(null),
        save: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({ affected: 1 }),
        getRepository: jest.fn().mockReturnValue({
          findOne: jest.fn().mockResolvedValue(null),
          save: jest.fn().mockResolvedValue({}),
        }),
      },
    };

    mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamsService,
        { provide: getRepositoryToken(Team), useValue: mockTeamRepo },
        { provide: getRepositoryToken(TeamMember), useValue: mockMemberRepo },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        { provide: UsersService, useValue: mockUsersService },
        { provide: FirebaseService, useValue: mockFirebaseService },
        { provide: getDataSourceToken(), useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<TeamsService>(TeamsService);
  });

  describe('create', () => {
    it('should create team', async () => {
      mockTeamRepo.create.mockReturnValue({ id: 'team-1', name: 'Team A' });
      mockTeamRepo.save.mockResolvedValue({ id: 'team-1', name: 'Team A' });

      const result = await service.create('user-1', 'event-1', 'Team A');

      expect(result).toHaveProperty('id');
    });
  });

  describe('getMyTeams', () => {
    it('should get user teams', async () => {
      mockTeamRepo.find.mockResolvedValue([{ id: 'team-1' }]);

      const result = await service.getMyTeams('user-1');

      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('inviteMember', () => {
    it('should invite member to team', async () => {
      mockTeamRepo.findOne.mockResolvedValue({
        id: 'team-1',
        name: 'Team A',
        event_id: 'event-1',
        created_by: 'user-1',
        members: [],
      });
      mockEventRepo.findOneBy.mockResolvedValue({
        id: 'event-1',
        title: 'Test Event',
        max_team_size: 5,
      });
      mockMemberRepo.save.mockResolvedValue({ id: 'member-1' });

      const result = await service.inviteMember(
        'user-1',
        'team-1',
        'user2@example.com',
      );

      expect(result).toBeDefined();
    });
  });

  describe('acceptInvite', () => {
    it('should accept team invite', async () => {
      const mockMemberRepoForQR = {
        findOne: jest.fn().mockResolvedValue({
          id: 'member-1',
          user_id: 'user-1',
          status: 'PENDING',
          team_id: 'team-1',
        }),
        save: jest
          .fn()
          .mockResolvedValue({ id: 'member-1', status: 'ACCEPTED' }),
      };

      const mockTeamRepoForQR = {
        findOne: jest.fn().mockResolvedValue({
          id: 'team-1',
          event_id: 'event-1',
          members: [],
        }),
      };

      const mockEventRepoForQR = {
        findOneBy: jest.fn().mockResolvedValue({
          id: 'event-1',
          max_team_size: 5,
        }),
      };

      // Update the mock to return proper repos for the transaction
      const mockQueryRunner = mockDataSource.createQueryRunner();
      mockQueryRunner.manager.getRepository = jest.fn((entity: any) => {
        if (entity.name === 'TeamMember') return mockMemberRepoForQR;
        if (entity.name === 'Team') return mockTeamRepoForQR;
        if (entity.name === 'Event') return mockEventRepoForQR;
        return mockMemberRepoForQR; // default
      });

      const result = await service.acceptInvite('member-1', 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('rejectInvite', () => {
    it('should reject team invite', async () => {
      mockMemberRepo.findOne.mockResolvedValue({
        id: 'member-1',
        user_id: 'user-1',
        status: 'PENDING',
      });
      mockMemberRepo.save.mockResolvedValue({
        id: 'member-1',
        status: 'REJECTED',
      });

      const result = await service.rejectInvite('member-1', 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('getMyPendingInvites', () => {
    it('should get pending invites', async () => {
      mockTeamRepo.find.mockResolvedValue([{ id: 'invite-1' }]);

      const result = await service.getMyPendingInvites('user-1');

      expect(Array.isArray(result)).toBe(true);
    });
  });
});
