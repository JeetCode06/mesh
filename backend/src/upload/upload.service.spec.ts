jest.mock('file-type', () => ({
  fileTypeFromBuffer: jest
    .fn()
    .mockResolvedValue({ mime: 'image/jpeg', ext: 'jpg' }),
}));

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({
    send: jest.fn().mockResolvedValue({
      Location: 'https://bucket.s3.amazonaws.com/test.jpg',
    }),
  })),
  PutObjectCommand: jest.fn(),
  DeleteObjectCommand: jest.fn(),
  GetObjectCommand: jest.fn(),
  HeadBucketCommand: jest.fn(),
  CreateBucketCommand: jest.fn(),
}));

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://signed-url.example.com'),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { UploadService } from './upload.service';
import { ConfigService } from '@nestjs/config';

describe('UploadService', () => {
  let service: UploadService;
  let mockConfigService: any;

  beforeEach(async () => {
    mockConfigService = {
      get: jest.fn(
        (key: string, fallback?: string) =>
          ({ AWS_REGION: 'ap-south-1' })[key] ?? fallback,
      ),
      getOrThrow: jest.fn().mockReturnValue('bucket-name'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<UploadService>(UploadService);
  });

  describe('uploadFile', () => {
    it('should upload file', async () => {
      const buffer = Buffer.from('test');
      const originalName = 'test.jpg';
      const mimeType = 'image/jpeg';

      const result = await service.uploadFile(buffer, originalName, mimeType);

      expect(result).toBeDefined();
    });
  });

  describe('uploadPrivateDocument', () => {
    it('keeps PDFs under private/documents so the link resolves', async () => {
      const { fileTypeFromBuffer } = jest.requireMock('file-type');
      fileTypeFromBuffer.mockResolvedValueOnce({
        mime: 'application/pdf',
        ext: 'pdf',
      });

      const url = await service.uploadPrivateDocument(
        Buffer.from('%PDF-1.4'),
        'signed.pdf',
      );

      expect(url).toMatch(/\/api\/v1\/files\/private\/documents\/[^/]+\.pdf$/);
    });
  });

  describe('uploadPhoto', () => {
    it('should upload photo', async () => {
      const buffer = Buffer.from('test');
      const originalName = 'photo.jpg';
      const mimeType = 'image/jpeg';

      const result = await service.uploadPhoto(buffer, originalName, mimeType);

      expect(result).toBeDefined();
    });
  });

  describe('uploadPdf', () => {
    it('should upload PDF', async () => {
      const buffer = Buffer.from('test');
      const fileName = 'document.pdf';

      const result = await service.uploadPdf(buffer, fileName);

      expect(result).toBeDefined();
    });
  });

  describe('object URLs', () => {
    const build = async (env: Record<string, string>) => {
      const module = await Test.createTestingModule({
        providers: [
          UploadService,
          {
            provide: ConfigService,
            useValue: {
              get: jest.fn(
                (key: string, fallback?: string) => env[key] ?? fallback,
              ),
              getOrThrow: jest.fn().mockReturnValue('mesh'),
            },
          },
        ],
      }).compile();
      return module.get(UploadService);
    };

    it('uses AWS virtual-hosted URLs by default', async () => {
      const svc = await build({ AWS_REGION: 'ap-south-1' });
      expect(svc.publicOrigin).toBe('https://mesh.s3.ap-south-1.amazonaws.com');
      expect(
        svc.extractKey('https://mesh.s3.ap-south-1.amazonaws.com/a/b.png'),
      ).toBe('a/b.png');
    });

    it('uses path-style URLs on the public endpoint for S3-compatible stores', async () => {
      const svc = await build({
        S3_ENDPOINT: 'http://minio:9000',
        S3_PUBLIC_ENDPOINT: 'http://localhost:9000/',
      });
      expect(svc.publicOrigin).toBe('http://localhost:9000');
      expect(svc.extractKey('http://localhost:9000/mesh/posters/x.jpg')).toBe(
        'posters/x.jpg',
      );
      const url = await svc.uploadFile(Buffer.from('x'), 'x.jpg', 'image/jpeg');
      expect(url.startsWith('http://localhost:9000/mesh/')).toBe(true);
    });

    it('passes bare keys through', async () => {
      const svc = await build({});
      expect(svc.extractKey('certificates/abc.pdf')).toBe(
        'certificates/abc.pdf',
      );
    });
  });
});
