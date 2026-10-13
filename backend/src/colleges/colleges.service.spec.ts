import { Test, TestingModule } from '@nestjs/testing';
import { CollegesService } from './colleges.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { College } from './entities/college.entity';

describe('CollegesService', () => {
  let service: CollegesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CollegesService,
        {
          provide: getRepositoryToken(College), // Provide the mock repository
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
            find: jest.fn(),
            findOne: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CollegesService>(CollegesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
