import { Test, TestingModule } from '@nestjs/testing';
import { RegistrationsController } from './registrations.controller';
import { RegistrationsService } from './registrations.service';

describe('RegistrationsController', () => {
  let controller: RegistrationsController;
  let mockService: any;

  beforeEach(async () => {
    mockService = {
      create: jest.fn().mockResolvedValue({ id: 'reg-1' }),
      findMyTickets: jest.fn().mockResolvedValue([]),
      remove: jest.fn().mockResolvedValue({}),
      findTicket: jest.fn().mockResolvedValue({ id: 'reg-1' }),
      getQrCode: jest.fn().mockResolvedValue({ qr_code: 'qr-code' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RegistrationsController],
      providers: [{ provide: RegistrationsService, useValue: mockService }],
    }).compile();

    controller = module.get<RegistrationsController>(RegistrationsController);
  });

  describe('create', () => {
    it('should create registration', async () => {
      const registerDto = { event_id: 'event-1' };
      const result = await controller.create(registerDto, {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getMyTickets', () => {
    it('should get user registrations', async () => {
      const result = await controller.getMyTickets(
        { user: { id: 'user-1' } },
        '1',
        '20',
      );
      expect(Array.isArray(result) || result).toBeTruthy();
    });
  });

  describe('cancel', () => {
    it('should cancel registration', async () => {
      const result = await controller.cancel('reg-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('findOne', () => {
    it('should get registration', async () => {
      const result = await controller.findOne('reg-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });

  describe('getQrCode', () => {
    it('should get QR code', async () => {
      const result = await controller.getQrCode('reg-1', {
        user: { id: 'user-1' },
      });
      expect(result).toBeDefined();
    });
  });
});
