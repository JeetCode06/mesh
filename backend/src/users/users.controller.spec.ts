import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { AccountDataService } from './account-data';
import { User } from './entities/user.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Team } from '../teams/entities/team.entity';
import { UserInterestCategory } from './entities/user-interest-category.entity';
import { ClubFollow } from '../clubs/entities/club-follow.entity';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';

/**
 * UsersService requires 5 repository tokens: User, Registration, Team,
 * UserInterestCategory, ClubFollow.
 */
const mockRepo = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  count: jest.fn(),
  create: jest.fn(),
  save: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
});

describe('UsersController', () => {
  let controller: UsersController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        UsersService,
        { provide: AccountDataService, useValue: {} },
        { provide: getRepositoryToken(User), useValue: mockRepo() },
        { provide: getRepositoryToken(Registration), useValue: mockRepo() },
        { provide: getRepositoryToken(Team), useValue: mockRepo() },
        {
          provide: getRepositoryToken(UserInterestCategory),
          useValue: mockRepo(),
        },
        { provide: getRepositoryToken(ClubFollow), useValue: mockRepo() },
        {
          provide: CollegesService,
          useValue: fakeColleges({ departments: { CS: 'Computer Science' } }),
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
