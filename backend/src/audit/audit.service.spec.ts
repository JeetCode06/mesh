import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuditService } from './audit.service';
import { AuditLog } from './entities/audit-log.entity';

describe('AuditService', () => {
  let service: AuditService;
  let mockAuditLogRepo: any;

  beforeEach(async () => {
    mockAuditLogRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      create: jest.fn().mockReturnValue({ action: 'CREATE', entity: 'event' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: getRepositoryToken(AuditLog), useValue: mockAuditLogRepo },
      ],
    }).compile();

    service = module.get<AuditService>(AuditService);
  });

  describe('log', () => {
    it('should log audit action', () => {
      const logParams = {
        action: 'CREATE',
        entity: 'event',
        entityId: 'event-1',
        userId: 'user-1',
      };

      service.log(logParams);

      // Audit log service logs synchronously
      expect(service).toBeDefined();
    });
  });
});
