import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { PhotosController } from './photos.controller';
import { PhotosService } from './photos.service';
import { Event } from '../events/entities/event.entity';
import { FeatureFlagService } from '../billing/feature-flag.service';

describe('PhotosController', () => {
  let controller: PhotosController;
  let mockService: any;
  let mockEventRepo: any;
  let mockFeatureFlagService: any;

  beforeEach(async () => {
    mockService = {
      uploadPhoto: jest.fn().mockResolvedValue({ id: 'photo-1' }),
      getPhotos: jest.fn().mockResolvedValue([]),
      deletePhoto: jest.fn().mockResolvedValue({}),
    };

    mockEventRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'event-1', college_id: 'college-1' }),
    };

    mockFeatureFlagService = {
      isEnabled: jest.fn().mockReturnValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PhotosController],
      providers: [
        { provide: PhotosService, useValue: mockService },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        { provide: FeatureFlagService, useValue: mockFeatureFlagService },
      ],
    }).compile();

    controller = module.get<PhotosController>(PhotosController);
  });

  describe('uploadPhoto', () => {
    it('should upload photo', async () => {
      const file = {
        filename: 'photo.jpg',
        mimetype: 'image/jpeg',
        size: 2048,
        buffer: Buffer.from('test'),
      };
      const uploadDto = { event_id: 'event-1' };
      const req = { user: { id: 'user-1', role: 'STUDENT' } };
      const result = await controller.uploadPhoto(
        'event-1',
        file,
        uploadDto,
        req,
      );
      expect(result).toBeDefined();
    });
  });

  describe('getPhotos', () => {
    it('should get event photos', async () => {
      const req = {
        user: { id: 'user-1', role: 'STUDENT', collegeId: 'college-1' },
      };
      const result = await controller.getPhotos('event-1', req, '1', '20');
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('deletePhoto', () => {
    it('should delete photo', async () => {
      const req = { user: { id: 'user-1', role: 'STUDENT' } };
      const result = await controller.deletePhoto('event-1', 'photo-1', req);
      expect(result).toBeDefined();
    });
  });
});
