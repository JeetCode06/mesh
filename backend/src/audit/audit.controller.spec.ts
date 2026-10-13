import { Test, TestingModule } from '@nestjs/testing';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

describe('AuditController', () => {
  let controller: AuditController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      logAction: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      getAuditLogs: jest.fn().mockResolvedValue([]),
      getUserAuditLogs: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuditController],
      providers: [{ provide: AuditService, useValue: mockService }],
    }).compile();

    controller = module.get<AuditController>(AuditController);
  });

  describe('getAuditLogs', () => {
    it('should get audit logs', async () => {
      const result = await controller.getAuditLogs(
        'event-1',
        {},
        { user: { id: 'user-1' } },
      );
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getUserAuditLogs', () => {
    it('should get user audit logs', async () => {
      const result = await controller.getUserAuditLogs(
        'user-1',
        {},
        { user: { id: 'user-1' } },
      );
      expect(Array.isArray(result)).toBe(true);
    });
  });
});
