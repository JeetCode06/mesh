import { Test, TestingModule } from '@nestjs/testing';
import { WaitlistController } from './waitlist.controller';
import { WaitlistService } from './waitlist.service';

describe('WaitlistController', () => {
  let controller: WaitlistController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      join: jest.fn().mockResolvedValue({ id: 'wl-1' }),
      getWaitlistForEvent: jest.fn().mockResolvedValue([]),
      leave: jest.fn().mockResolvedValue({}),
      getMyPosition: jest.fn().mockResolvedValue({ position: 5 }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WaitlistController],
      providers: [{ provide: WaitlistService, useValue: mockService }],
    }).compile();

    controller = module.get<WaitlistController>(WaitlistController);
  });

  describe('join', () => {
    it('should join waitlist', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.join('event-1', req);
      expect(result).toBeDefined();
    });
  });

  describe('getWaitlistForEvent', () => {
    it('should get event waitlist', async () => {
      const req = {
        user: { id: 'user-1', role: 'ADMIN', college_id: 'college-1' },
      };
      const result = await controller.getWaitlistForEvent(
        'event-1',
        req,
        '1',
        '20',
      );
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('leave', () => {
    it('should leave waitlist', async () => {
      const req = { user: { id: 'user-1' } };
      const result = await controller.leave('wl-1', req);
      expect(result).toBeDefined();
    });
  });

  describe('getMyPosition', () => {
    it('should get user position', async () => {
      const req = {
        user: { id: 'user-1', role: 'STUDENT', college_id: 'college-1' },
      };
      const result = await controller.getMyPosition('event-1', req);
      expect(result).toBeDefined();
    });
  });
});
