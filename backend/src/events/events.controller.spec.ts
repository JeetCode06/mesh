import { ReportsService } from '../operators/reports.service';
import { Test, TestingModule } from '@nestjs/testing';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { ClubsService } from '../clubs/clubs.service';

describe('EventsController', () => {
  let controller: EventsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EventsController],
      providers: [
        {
          provide: EventsService,
          useValue: {
            create: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
            findBySlug: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
            getAttendees: jest.fn(),
            saveEvent: jest.fn(),
            unsaveEvent: jest.fn(),
            getSavedEvents: jest.fn(),
            isEventSaved: jest.fn(),
            findByFollowedClubs: jest.fn(),
          },
        },
        {
          provide: ClubsService,
          useValue: { findOne: jest.fn(), findAll: jest.fn() },
        },
        { provide: ReportsService, useValue: { report: jest.fn() } },
      ],
    }).compile();

    controller = module.get<EventsController>(EventsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
