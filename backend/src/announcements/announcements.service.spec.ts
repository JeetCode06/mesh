import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnnouncementsService } from './announcements.service';
import { Announcement } from './entities/announcement.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let mockAnnouncementRepo: any;
  let mockClubRepo: any;
  let mockMembershipRepo: any;

  beforeEach(async () => {
    mockAnnouncementRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      save: jest.fn(),
      create: jest.fn(),
      remove: jest.fn(),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    mockClubRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'club-1', college_id: 'college-1' }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ role: 'LEAD' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnouncementsService,
        {
          provide: getRepositoryToken(Announcement),
          useValue: mockAnnouncementRepo,
        },
        { provide: getRepositoryToken(Club), useValue: mockClubRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
      ],
    }).compile();

    service = module.get<AnnouncementsService>(AnnouncementsService);
  });

  describe('findAll', () => {
    it('should find all announcements', async () => {
      mockAnnouncementRepo.findAndCount.mockResolvedValue([
        [{ id: 'ann-1', title: 'Test' }],
        1,
      ]);

      const result = await service.findAll('club-1', 'college-1', 1, 20);

      expect(result).toHaveProperty('data');
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('findOne', () => {
    it('should find announcement by id', async () => {
      mockAnnouncementRepo.findOne.mockResolvedValue({
        id: 'ann-1',
        title: 'Test',
      });

      const result = await service.findOne('ann-1');

      expect(result).toHaveProperty('id');
    });
  });

  describe('create', () => {
    it('should create announcement', async () => {
      const createDto = { title: 'Test', content: 'Test content' };
      mockAnnouncementRepo.create.mockReturnValue(createDto);
      mockAnnouncementRepo.save.mockResolvedValue({
        id: 'ann-1',
        ...createDto,
      });

      const result = await service.create(createDto, 'user-1', 'college-1');

      expect(result).toHaveProperty('id');
    });
  });

  describe('update', () => {
    it('should update announcement', async () => {
      mockAnnouncementRepo.findOne.mockResolvedValue({ id: 'ann-1' });
      mockAnnouncementRepo.save.mockResolvedValue({
        id: 'ann-1',
        title: 'Updated',
      });

      const result = await service.update('ann-1', { title: 'Updated' });

      expect(result.title).toBe('Updated');
    });
  });

  describe('remove', () => {
    it('should remove announcement', async () => {
      mockAnnouncementRepo.findOne.mockResolvedValue({ id: 'ann-1' });
      mockAnnouncementRepo.softDelete.mockResolvedValue({ affected: 1 });

      await service.remove('ann-1');

      expect(mockAnnouncementRepo.softDelete).toHaveBeenCalled();
    });
  });
});
