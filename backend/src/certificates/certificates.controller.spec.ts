import { Test, TestingModule } from '@nestjs/testing';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { UploadService } from '../upload/upload.service';

describe('CertificatesController', () => {
  let controller: CertificatesController;
  let mockService: any;
  let mockUploadService: any;

  beforeEach(async () => {
    mockService = {
      createTemplate: jest.fn().mockResolvedValue({ id: 'template-1' }),
      getTemplate: jest.fn().mockResolvedValue({ id: 'template-1' }),
      generatePreview: jest.fn().mockResolvedValue(Buffer.from('pdf')),
      generateForEvent: jest.fn().mockResolvedValue({ job_id: 'job-1' }),
      getJobStatus: jest.fn().mockResolvedValue({ status: 'completed' }),
      getMyCertificates: jest.fn().mockResolvedValue([]),
      getCertificateForDownload: jest.fn().mockResolvedValue('s3-key'),
    };

    mockUploadService = {
      getObjectStream: jest.fn().mockResolvedValue({
        body: { pipe: jest.fn(), destroy: jest.fn() },
        contentType: 'application/pdf',
        contentLength: 1024,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CertificatesController],
      providers: [
        { provide: CertificatesService, useValue: mockService },
        { provide: UploadService, useValue: mockUploadService },
      ],
    }).compile();

    controller = module.get<CertificatesController>(CertificatesController);
  });

  describe('createTemplate', () => {
    it('should create certificate template', async () => {
      const file = {
        buffer: Buffer.from('test'),
        mimetype: 'image/png',
        originalname: 'template.png',
      };
      const fieldsJson = '[]';
      const req = { user: { id: 'user-1' } };
      const result = await controller.createTemplate(
        'event-1',
        file,
        fieldsJson,
        req,
      );
      expect(result).toBeDefined();
    });
  });

  describe('getMyCertificates', () => {
    it('should get user certificates', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.getMyCertificates(req);
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('getTemplate', () => {
    it('should get certificate template', async () => {
      const result = await controller.getTemplate('event-1');
      expect(result).toBeDefined();
    });
  });

  describe('generateForEvent', () => {
    it('should generate certificates for event', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.generateForEvent('event-1', req);
      expect(result).toBeDefined();
    });
  });

  describe('downloadCertificate', () => {
    it('should download certificate', async () => {
      const req = { user: { id: 'user-1' }, on: jest.fn() };
      const mockBody = { destroy: jest.fn(), pipe: jest.fn() };
      const mockRes = {
        setHeader: jest.fn(),
        send: jest.fn(),
        pipe: jest.fn(),
      };
      mockUploadService.getObjectStream.mockResolvedValue({
        body: mockBody,
        contentType: 'application/pdf',
        contentLength: 1024,
      });
      await controller.downloadCertificate('cert-1', req, mockRes);
      expect(mockRes.setHeader).toHaveBeenCalled();
    });
  });
});
