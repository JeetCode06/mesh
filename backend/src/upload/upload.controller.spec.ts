import { Test, TestingModule } from '@nestjs/testing';
import { UploadController } from './upload.controller';
import { UploadService } from './upload.service';

describe('UploadController', () => {
  let controller: UploadController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      uploadPublicImage: jest
        .fn()
        .mockResolvedValue({ url: 'https://example.com/file.jpg' }),
      deleteFile: jest.fn().mockResolvedValue({}),
      validateFile: jest.fn().mockReturnValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UploadController],
      providers: [{ provide: UploadService, useValue: mockService }],
    }).compile();

    controller = module.get<UploadController>(UploadController);
  });

  describe('uploadImage', () => {
    it('should upload image', async () => {
      const file = {
        filename: 'test.jpg',
        mimetype: 'image/jpeg',
        size: 1024,
        buffer: Buffer.from('test'),
      };
      const result = await controller.uploadImage(file);
      expect(result).toBeDefined();
    });
  });
});
