jest.mock('./event-audience', () => ({
  ...jest.requireActual('./event-audience'),
  // Who may come is covered by the API suite; here everyone may.
  assertCanAttend: jest.fn().mockResolvedValue(undefined),
  canAttend: jest.fn().mockResolvedValue(true),
  audienceCollegeIds: jest.fn().mockResolvedValue(null),
}));
import { IntegrationsService } from '../integrations/integrations.service';
import { InboxService } from '../inbox/inbox.service';
import { VenuesService } from '../venues/venues.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EventsService } from './events.service';
import { Event } from './entities/event.entity';
import { SavedEvent } from './entities/saved-event.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubsService } from '../clubs/clubs.service';
import { PaymentsService } from '../payments/payments.service';
import { UsersService } from '../users/users.service';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';
import { FestsService } from '../fests/fests.service';

describe('EventsService', () => {
  let service: EventsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: IntegrationsService, useValue: { emit: jest.fn() } },
        EventsService,
        { provide: InboxService, useValue: { notify: jest.fn() } },
        { provide: CollegesService, useValue: fakeColleges() },
        { provide: FestsService, useValue: { assertCanAddEvent: jest.fn() } },
        {
          provide: getRepositoryToken(Event),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
            update: jest.fn(),
            softDelete: jest.fn(),
            createQueryBuilder: jest.fn().mockReturnValue({
              leftJoinAndSelect: jest.fn().mockReturnThis(),
              where: jest.fn().mockReturnThis(),
              andWhere: jest.fn().mockReturnThis(),
              skip: jest.fn().mockReturnThis(),
              take: jest.fn().mockReturnThis(),
              orderBy: jest.fn().mockReturnThis(),
              getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
            }),
          },
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: { find: jest.fn(), findOne: jest.fn(), save: jest.fn() },
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: { find: jest.fn(), findOne: jest.fn(), save: jest.fn() },
        },
        {
          provide: getRepositoryToken(SavedEvent),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            save: jest.fn(),
            delete: jest.fn(),
            count: jest.fn(),
          },
        },
        {
          provide: ClubsService,
          useValue: { findOne: jest.fn(), findAll: jest.fn() },
        },
        {
          provide: PaymentsService,
          useValue: { refundByRegistrationId: jest.fn() },
        },
        {
          provide: UsersService,
          useValue: {
            findOne: jest.fn(),
            findTokensByCollegeId: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: VenuesService,
          useValue: {
            findRoom: jest.fn(),
            clashes: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
