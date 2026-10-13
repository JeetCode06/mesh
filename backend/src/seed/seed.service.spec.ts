import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SeedService } from './seed.service';
import { College } from '../colleges/entities/college.entity';
import { User } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event } from '../events/entities/event.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { FacultyAdvisor } from '../faculty-advisor/entities/faculty-advisor.entity';

/**
 * SeedService injects eight repositories: College, User, Club, ClubMembership,
 * Category, Event, ActivityPointRule, FacultyAdvisor.
 */
const mockRepo = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  count: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
});

describe('SeedService', () => {
  let service: SeedService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeedService,
        { provide: getRepositoryToken(College), useValue: mockRepo() },
        { provide: getRepositoryToken(User), useValue: mockRepo() },
        { provide: getRepositoryToken(Club), useValue: mockRepo() },
        { provide: getRepositoryToken(ClubMembership), useValue: mockRepo() },
        { provide: getRepositoryToken(Category), useValue: mockRepo() },
        { provide: getRepositoryToken(Event), useValue: mockRepo() },
        {
          provide: getRepositoryToken(ActivityPointRule),
          useValue: mockRepo(),
        },
        { provide: getRepositoryToken(FacultyAdvisor), useValue: mockRepo() },
      ],
    }).compile();

    service = module.get<SeedService>(SeedService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
