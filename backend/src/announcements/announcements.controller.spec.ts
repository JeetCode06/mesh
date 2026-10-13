import { Test, TestingModule } from '@nestjs/testing';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { FacultyAdvisorService } from '../faculty-advisor/faculty-advisor.service';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

describe('AnnouncementsController', () => {
  let controller: AnnouncementsController;
  let mockService: any;
  let mockFaService: any;
  let mockUsersService: any;
  let mockFirebaseService: any;

  beforeEach(async () => {
    mockService = {
      findAll: jest
        .fn()
        .mockResolvedValue({ data: [], total: 0, page: 1, limit: 20 }),
      findOne: jest.fn().mockResolvedValue({
        id: 'ann-1',
        college_id: 'college-1',
        posted_by: 'user-1',
      }),
      create: jest.fn().mockResolvedValue({ id: 'ann-1' }),
      update: jest.fn().mockResolvedValue({ id: 'ann-1' }),
      remove: jest.fn().mockResolvedValue({}),
    };

    mockFaService = {
      getCohorts: jest.fn().mockResolvedValue([]),
    };

    mockUsersService = {
      findTokensByCohort: jest.fn().mockResolvedValue([]),
    };

    mockFirebaseService = {
      sendToMany: jest.fn().mockResolvedValue({}),
      sendToDevice: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnnouncementsController],
      providers: [
        { provide: AnnouncementsService, useValue: mockService },
        { provide: FacultyAdvisorService, useValue: mockFaService },
        { provide: UsersService, useValue: mockUsersService },
        { provide: FirebaseService, useValue: mockFirebaseService },
      ],
    }).compile();

    controller = module.get<AnnouncementsController>(AnnouncementsController);
  });

  describe('findAll', () => {
    it('should return announcements', async () => {
      mockService.findAll.mockResolvedValue({
        data: [],
        total: 0,
        page: 1,
        limit: 20,
      });
      const result = await controller.findAll(
        undefined,
        'college-1',
        '1',
        '20',
        { user: { id: 'user-1', collegeId: 'college-1' } },
      );
      expect(result).toHaveProperty('data');
    });
  });

  describe('findOne', () => {
    it('should return single announcement', async () => {
      const result = await controller.findOne('ann-1', {
        user: { id: 'user-1', collegeId: 'college-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('create', () => {
    it('should create announcement', async () => {
      const createDto = {
        title: 'Test',
        content: 'Test content',
        club_id: 'club-1',
      };
      const result = await controller.create(createDto, {
        user: { id: 'user-1', collegeId: 'college-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('update', () => {
    it('should update announcement', async () => {
      const updateDto = { title: 'Updated' };
      const result = await controller.update('ann-1', updateDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('remove', () => {
    it('should delete announcement', async () => {
      const result = await controller.remove('ann-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('broadcastToCohort', () => {
    it('should broadcast to cohort', async () => {
      const broadcastDto = {
        title: 'Broadcast',
        body: 'Test',
        department: 'CS',
        batch_year: 2024,
        college_id: 'college-1',
      };
      const result = await controller.broadcastToCohort(broadcastDto, {
        user: { id: 'user-1', role: 'ADMIN', collegeId: 'college-1' },
      });
      expect(result).toHaveProperty('message');
    });
  });
});
