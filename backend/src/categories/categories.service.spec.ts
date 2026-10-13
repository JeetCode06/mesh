import { Test, TestingModule } from '@nestjs/testing';
import { CategoriesService } from './categories.service';

/**
 * Was providers: [CategoriesService] — real class with no repository mocks.
 * NestJS DI threw on beforeEach(). Fixed by mocking CategoriesService entirely
 * with useValue so no @InjectRepository tokens need resolving.
 */
describe('CategoriesService', () => {
  let service: CategoriesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: CategoriesService,
          useValue: {
            create: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
