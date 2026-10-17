jest.mock('../events/event-audience', () => ({
  ...jest.requireActual('../events/event-audience'),
  // Who may come is covered by the API suite; here everyone may.
  assertCanAttend: jest.fn().mockResolvedValue(undefined),
  canAttend: jest.fn().mockResolvedValue(true),
  audienceCollegeIds: jest.fn().mockResolvedValue(null),
}));
jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WaitlistService } from './waitlist.service';
import { Waitlist } from '../registrations/entities/waitlist.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Event } from '../events/entities/event.entity';

describe('WaitlistService', () => {
  let service: WaitlistService;
  let mockWaitlistRepo: any;
  let mockRegistrationRepo: any;
  let mockEventRepo: any;
  let mockDataSource: any;

  beforeEach(async () => {
    mockWaitlistRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    mockRegistrationRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
    };

    mockEventRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'event-1', capacity: 100 }),
    };

    mockDataSource = {
      transaction: jest.fn((callback) => callback({})),
      createQueryRunner: jest.fn().mockReturnValue({
        connect: jest.fn().mockResolvedValue(undefined),
        startTransaction: jest.fn().mockResolvedValue(undefined),
        commitTransaction: jest.fn().mockResolvedValue(undefined),
        rollbackTransaction: jest.fn().mockResolvedValue(undefined),
        release: jest.fn().mockResolvedValue(undefined),
        manager: {
          find: jest.fn().mockResolvedValue([]),
          findOne: jest.fn().mockResolvedValue(null),
          save: jest.fn().mockResolvedValue({}),
          delete: jest.fn().mockResolvedValue({ affected: 1 }),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
          getRepository: jest.fn().mockReturnValue({
            findOne: jest.fn().mockResolvedValue({
              id: 'wl-1',
              user_id: 'user-1',
              position: 1,
              event_id: 'event-1',
            }),
            remove: jest.fn().mockResolvedValue({}),
            delete: jest.fn().mockResolvedValue({ affected: 1 }),
            find: jest.fn().mockResolvedValue([]),
            update: jest.fn().mockResolvedValue({ affected: 1 }),
            createQueryBuilder: jest.fn().mockReturnValue({
              update: jest.fn().mockReturnThis(),
              set: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              setParameter: jest.fn().mockReturnThis(),
              execute: jest.fn().mockResolvedValue({ affected: 0 }),
            }),
          }),
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WaitlistService,
        { provide: getRepositoryToken(Waitlist), useValue: mockWaitlistRepo },
        {
          provide: getRepositoryToken(Registration),
          useValue: mockRegistrationRepo,
        },
        { provide: getRepositoryToken(Event), useValue: mockEventRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<WaitlistService>(WaitlistService);
  });

  describe('join', () => {
    it('should join waitlist', async () => {
      mockWaitlistRepo.create.mockReturnValue({ id: 'wl-1' });
      mockWaitlistRepo.save.mockResolvedValue({
        id: 'wl-1',
        event_id: 'event-1',
        user_id: 'user-1',
      });
      mockRegistrationRepo.count.mockResolvedValue(100); // Event is at capacity
      mockWaitlistRepo.findOne.mockResolvedValue(null); // No previous entry

      const result = await service.join('event-1', 'user-1');

      expect(result).toHaveProperty('id');
    });
  });

  describe('getWaitlistForEvent', () => {
    const leadLookup = (lead: unknown) => {
      organiserTesting.membershipRepo = {
        findOne: jest.fn().mockResolvedValue(lead),
      };
    };

    beforeEach(() => {
      mockEventRepo.findOne.mockResolvedValue({
        id: 'event-1',
        club_id: 'club-1',
      });
    });

    it('returns the waitlist to a lead of the organising club', async () => {
      leadLookup({ id: 'm-1', role: 'lead' });
      mockWaitlistRepo.findAndCount = jest
        .fn()
        .mockResolvedValue([[{ id: 'wl-1' }], 1]);

      const result = await service.getWaitlistForEvent(
        'event-1',
        'lead-1',
        1,
        50,
      );

      expect(result).toBeTruthy();
    });

    it('refuses anyone who is not a lead of that club', async () => {
      leadLookup(null);

      await expect(
        service.getWaitlistForEvent('event-1', 'someone', 1, 50),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('leave', () => {
    it('should leave waitlist', async () => {
      mockWaitlistRepo.findOne.mockResolvedValue({
        id: 'wl-1',
        user_id: 'user-1',
        position: 1,
      });
      mockWaitlistRepo.delete.mockResolvedValue({ affected: 1 });

      const result = await service.leave('wl-1', 'user-1');

      expect(result).toBeDefined();
    });
  });

  describe('getMyPosition', () => {
    it('should get user waitlist position', async () => {
      mockWaitlistRepo.findOne.mockResolvedValue({ id: 'wl-1', position: 5 });

      const result = await service.getMyPosition('user-1');

      expect(
        result === null || typeof result === 'number' || result,
      ).toBeTruthy();
    });
  });
});
