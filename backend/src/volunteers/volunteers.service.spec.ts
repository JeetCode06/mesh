import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { VolunteersService } from './volunteers.service';
import { VolunteerStation } from './entities/volunteer-station.entity';
import { VolunteerAssignment } from './entities/volunteer-assignment.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

describe('VolunteersService', () => {
  let service: VolunteersService;
  let mockStationRepo: any;
  let mockAssignmentRepo: any;
  let mockMembershipRepo: any;
  let mockEventRepo: any;

  beforeEach(async () => {
    mockStationRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    mockAssignmentRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      count: jest.fn().mockResolvedValue(0),
    };

    mockEventRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', club_id: 'club-1' }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockImplementation(async (query) => {
        // Return lead for user-1, volunteer for anyone else (lowercase enum values)
        const userId = query?.where?.user_id;
        const role = userId === 'user-1' ? 'lead' : 'volunteer';
        return { id: 'member-1', role, club_id: 'club-1' };
      }),
    };

    const mockUsersService = {
      findOne: jest.fn().mockResolvedValue({ id: 'user-1' }),
    };

    const mockFirebaseService = {
      sendToDevice: jest.fn(),
    };

    const mockLogger = {
      warn: jest.fn(),
      error: jest.fn(),
      log: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VolunteersService,
        {
          provide: getRepositoryToken(VolunteerStation),
          useValue: mockStationRepo,
        },
        {
          provide: getRepositoryToken(VolunteerAssignment),
          useValue: mockAssignmentRepo,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        { provide: UsersService, useValue: mockUsersService },
        { provide: FirebaseService, useValue: mockFirebaseService },
        { provide: 'PinoLogger:VolunteersService', useValue: mockLogger },
      ],
    }).compile();

    service = module.get<VolunteersService>(VolunteersService);
  });

  describe('createStation', () => {
    it('should create volunteer station', async () => {
      const createDto = { event_id: 'event-1', name: 'Station 1' };
      mockStationRepo.create.mockReturnValue(createDto);
      mockStationRepo.save.mockResolvedValue({ id: 'station-1', ...createDto });
      mockEventRepo = {
        findOne: jest.fn().mockResolvedValue({ id: 'event-1' }),
      };

      const result = await service.createStation('user-1', createDto);

      expect(result).toBeDefined();
    });
  });

  describe('getStations', () => {
    it('should get event stations', async () => {
      mockStationRepo.find.mockResolvedValue([{ id: 'station-1' }]);

      const result = await service.getStations('event-1');

      expect(result).toBeDefined();
    });
  });

  describe('assignVolunteer', () => {
    it('should assign volunteer', async () => {
      mockAssignmentRepo.create.mockReturnValue({ id: 'assign-1' });
      mockAssignmentRepo.save.mockResolvedValue({ id: 'assign-1' });
      mockStationRepo.findOne.mockResolvedValue({
        id: 'station-1',
        event_id: 'event-1',
        club_id: 'club-1',
      });
      mockEventRepo.findOne.mockResolvedValue({
        id: 'event-1',
        club_id: 'club-1',
      });
      mockAssignmentRepo.count.mockResolvedValue(0);

      const result = await service.assignVolunteer(
        'station-1',
        { userId: 'vol-user-1' } as any,
        'user-1',
        'LEAD',
      );

      expect(result).toBeDefined();
    });
  });
});
