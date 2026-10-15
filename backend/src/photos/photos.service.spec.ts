jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PhotosService } from './photos.service';
import { EventPhoto } from './entities/event-photo.entity';
import { Event } from '../events/entities/event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UploadService } from '../upload/upload.service';

describe('PhotosService', () => {
  let service: PhotosService;
  let mockPhotoRepo: any;
  let mockMembershipRepo: any;

  beforeEach(async () => {
    mockPhotoRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      remove: jest.fn().mockResolvedValue({}),
    };

    const mockEventRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'event-1',
        club_id: 'club-1',
        title: 'Test Event',
      }),
    };

    mockMembershipRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'member-1', role: 'lead' }),
    };
    organiserTesting.membershipRepo = mockMembershipRepo;

    const mockUploadService = {
      uploadFile: jest.fn().mockResolvedValue({ key: 'photo-key' }),
      getSignedUrl: jest.fn().mockResolvedValue('https://signed-url.com'),
      uploadPhoto: jest.fn().mockResolvedValue('https://s3.url/photo.jpg'),
      extractKey: jest.fn().mockReturnValue('key-1'),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PhotosService,
        { provide: getRepositoryToken(EventPhoto), useValue: mockPhotoRepo },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: mockMembershipRepo,
        },
        { provide: UploadService, useValue: mockUploadService },
      ],
    }).compile();

    service = module.get<PhotosService>(PhotosService);
  });

  describe('uploadPhoto', () => {
    it('should upload photo', async () => {
      const file = {
        buffer: Buffer.from('test'),
        originalname: 'photo.jpg',
        mimetype: 'image/jpeg',
      } as any;
      const uploadDto = {};
      mockPhotoRepo.create.mockReturnValue({
        id: 'photo-1',
        photo_url: 'https://s3.url/photo.jpg',
        thumbnail_url: null,
      });
      mockPhotoRepo.save.mockResolvedValue({
        id: 'photo-1',
        photo_url: 'https://s3.url/photo.jpg',
        thumbnail_url: null,
      });
      // MembershipRole values are stored lowercase ('lead', not 'LEAD')
      mockMembershipRepo.findOne.mockResolvedValue({ role: 'lead' });

      const result = await service.uploadPhoto(
        'event-1',
        file,
        uploadDto,
        'user-1',
        'STUDENT',
      );

      expect(result).toBeDefined();
      expect(result.id).toBe('photo-1');
    });
  });

  describe('getPhotos', () => {
    it('should get event photos', async () => {
      mockPhotoRepo.findAndCount.mockResolvedValue([
        [{ id: 'photo-1', s3_key: 'key-1', thumbnail_s3_key: null }],
        1,
      ]);

      const result = await service.getPhotos('event-1');

      expect(result).toHaveProperty('data');
      expect(result).toHaveProperty('total');
      expect(result).toHaveProperty('page');
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('deletePhoto', () => {
    it('should delete photo as uploader', async () => {
      mockPhotoRepo.findOne.mockResolvedValue({
        id: 'photo-1',
        uploaded_by: 'user-1',
        event_id: 'event-1',
        s3_key: 'key-1',
        thumbnail_s3_key: null,
      });
      mockPhotoRepo.remove.mockResolvedValue({});

      await service.deletePhoto('event-1', 'photo-1', 'user-1', 'STUDENT');

      expect(mockPhotoRepo.remove).toHaveBeenCalled();
    });
  });
});
