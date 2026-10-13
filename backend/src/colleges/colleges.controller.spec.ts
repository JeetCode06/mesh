import { Test, TestingModule } from '@nestjs/testing';
import { CollegesController } from './colleges.controller';
import { CollegesService } from './colleges.service';

/**
 * Was providers: [CollegesService] — real class with no repository mocks.
 * NestJS DI threw on beforeEach(). Fixed by mocking CollegesService entirely
 * with useValue so no @InjectRepository tokens need resolving.
 */
describe('CollegesController', () => {
  let controller: CollegesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CollegesController],
      providers: [
        {
          provide: CollegesService,
          useValue: {
            create: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
            findByDomain: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<CollegesController>(CollegesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
