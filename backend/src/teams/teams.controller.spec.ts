import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';

describe('TeamsController', () => {
  let controller: TeamsController;
  let mockService: any;
  let mockJwtService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockService = {
      create: jest.fn().mockResolvedValue({ id: 'team-1' }),
      getMyTeams: jest.fn().mockResolvedValue([]),
      inviteMember: jest.fn().mockResolvedValue({ id: 'team-1' }),
      acceptInvite: jest.fn().mockResolvedValue({ id: 'team-1' }),
      rejectInvite: jest.fn().mockResolvedValue({}),
      getMyPendingInvites: jest.fn().mockResolvedValue([]),
    };

    mockJwtService = {
      sign: jest.fn().mockReturnValue('jwt-token'),
      verify: jest.fn().mockReturnValue({ sub: 'user-1' }),
    };

    mockConfigService = {
      get: jest.fn().mockReturnValue('value'),
      getOrThrow: jest.fn().mockReturnValue('value'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TeamsController],
      providers: [
        { provide: TeamsService, useValue: mockService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    controller = module.get<TeamsController>(TeamsController);
  });

  describe('create', () => {
    it('should create team', async () => {
      const createDto = { name: 'Team A', event_id: 'event-1' };
      const result = await controller.create(
        { user: { id: 'user-1' } },
        createDto,
      );
      expect(result).toBeDefined();
    });
  });

  describe('getMyTeams', () => {
    it('should get user teams', async () => {
      const result = await controller.getMyTeams({ user: { id: 'user-1' } });
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('invite', () => {
    it('should invite member to team', async () => {
      const inviteDto = { email: 'user2@example.com' };
      const result = await controller.invite(
        { user: { id: 'user-1' } },
        'team-1',
        inviteDto,
      );
      expect(result).toBeDefined();
    });
  });

  describe('acceptInvite', () => {
    it('should accept team invite', async () => {
      const result = await controller.acceptInvite(
        { user: { id: 'user-1' } },
        'member-1',
      );
      expect(result).toBeDefined();
    });
  });

  describe('rejectInvite', () => {
    it('should reject team invite', async () => {
      const result = await controller.rejectInvite(
        { user: { id: 'user-1' } },
        'member-1',
      );
      expect(result).toBeDefined();
    });
  });

  describe('getMyPendingInvites', () => {
    it('should get pending invites', async () => {
      const result = await controller.getMyPendingInvites({
        user: { id: 'user-1' },
      });
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });
});
