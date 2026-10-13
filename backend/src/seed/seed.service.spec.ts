import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { SeedService } from './seed.service';
import { User } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event } from '../events/entities/event.entity';
import { CollegeConfigService } from '../college-config/college-config.service';

const repo = () => ({
  findOne: jest.fn().mockResolvedValue(null),
  create: jest.fn((v: object) => v),
  save: jest.fn((v: object) =>
    Promise.resolve({ id: `id-${Math.random()}`, ...v }),
  ),
});

describe('SeedService', () => {
  let service: SeedService;
  let users: ReturnType<typeof repo>;
  let events: ReturnType<typeof repo>;
  let memberships: ReturnType<typeof repo>;

  beforeEach(async () => {
    users = repo();
    events = repo();
    memberships = repo();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeedService,
        { provide: getRepositoryToken(User), useValue: users },
        { provide: getRepositoryToken(Club), useValue: repo() },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: getRepositoryToken(Category), useValue: repo() },
        { provide: getRepositoryToken(Event), useValue: events },
        {
          provide: CollegeConfigService,
          useValue: {
            collegeId: 'college-1',
            config: {
              email_domains: ['example.edu'],
              departments: { CS: 'Computer Science' },
            },
          },
        },
      ],
    }).compile();

    service = module.get(SeedService);
  });

  it('creates demo accounts on the college domain', async () => {
    const result = await service.run();
    expect(result.accounts).toEqual([
      'demo.lead@example.edu',
      'demo.member@example.edu',
    ]);
    expect(users.save).toHaveBeenCalledWith(
      expect.objectContaining({ college_id: 'college-1', department: 'CS' }),
    );
    expect(memberships.save).toHaveBeenCalledTimes(2);
  });

  it('schedules demo events in the future', async () => {
    await service.run();
    const saved = events.save.mock.calls.map(
      ([e]) => e as { start_time: Date },
    );
    expect(saved).toHaveLength(2);
    for (const e of saved) {
      expect(e.start_time.getTime()).toBeGreaterThan(Date.now());
    }
  });

  it('does not duplicate anything on a second run', async () => {
    users.findOne.mockResolvedValue({ id: 'existing', email: 'x' });
    events.findOne.mockResolvedValue({ id: 'existing-event' });
    memberships.findOne.mockResolvedValue({ id: 'existing-membership' });
    await service.run();
    expect(users.save).not.toHaveBeenCalled();
    expect(events.save).not.toHaveBeenCalled();
    expect(memberships.save).not.toHaveBeenCalled();
  });
});
