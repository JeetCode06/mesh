import { Test, TestingModule } from '@nestjs/testing';
import { FacultyAdvisorController } from './faculty-advisor.controller';
import { FacultyAdvisorService } from './faculty-advisor.service';

describe('FacultyAdvisorController', () => {
  let controller: FacultyAdvisorController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      assign: jest.fn().mockResolvedValue({ id: 'fa-1' }),
      listAll: jest.fn().mockResolvedValue([]),
      remove: jest.fn().mockResolvedValue({}),
      getPendingDisputes: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [FacultyAdvisorController],
      providers: [{ provide: FacultyAdvisorService, useValue: mockService }],
    }).compile();

    controller = module.get<FacultyAdvisorController>(FacultyAdvisorController);
  });

  describe('assign', () => {
    it('should assign faculty advisor', async () => {
      const assignDto = { club_id: 'club-1', faculty_id: 'fac-1' };
      const req = { user: { id: 'user-1', role: 'ADMIN' }, ip: '127.0.0.1' };
      const result = await controller.assign(req, assignDto);
      expect(result).toBeDefined();
    });
  });

  describe('listAll', () => {
    it('should list faculty advisors', async () => {
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.listAll(req, '1', '20');
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('remove', () => {
    it('should remove faculty advisor', async () => {
      const req = { user: { id: 'user-1', role: 'ADMIN' } };
      const result = await controller.remove(req, 'fa-1');
      expect(result).toBeDefined();
    });
  });

  describe('getPending', () => {
    it('should get pending assignments', async () => {
      const req = { user: { id: 'user-1', role: 'FACULTY_ADVISOR' } };
      const result = await controller.getPending(req);
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });
});
