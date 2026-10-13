import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { SeedController } from './seed.controller';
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
 * SeedController depends on SeedService and ConfigService. SeedService injects
 * eight repositories: College, User, Club, ClubMembership, Category, Event,
 * ActivityPointRule, FacultyAdvisor.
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

describe('SeedController', () => {
  let controller: SeedController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SeedController],
      providers: [
        SeedService,
        {
          provide: ConfigService,
          useValue: { get: jest.fn(), getOrThrow: jest.fn() },
        },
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

    controller = module.get<SeedController>(SeedController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should deny seed endpoint when NODE_ENV is not development', () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(() => controller.seed('test-secret')).toThrow(
        'only available in development mode',
      );
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  it('should deny seed endpoint when NODE_ENV is unset', () => {
    const originalEnv = process.env.NODE_ENV;
    try {
      delete process.env.NODE_ENV;
      expect(() => controller.seed('test-secret')).toThrow(
        'only available in development mode',
      );
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });
});
