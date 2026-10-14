jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { VolunteersService } from './volunteers.service';
import { VolunteerStation } from './entities/volunteer-station.entity';
import { VolunteerAssignment } from './entities/volunteer-assignment.entity';
import { Event } from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';

describe('VolunteersService', () => {
  let service: VolunteersService;
  let stations: Record<string, jest.Mock>;
  let assignments: Record<string, jest.Mock>;
  let events: { findOne: jest.Mock };
  let memberships: { findOne: jest.Mock };
  let inbox: { notify: jest.Mock };

  const event = {
    id: 'e1',
    club_id: 'c1',
    title: 'Hack Night',
    club: { id: 'c1', settings: {} },
  };
  const station = {
    id: 's1',
    event_id: 'e1',
    name: 'Front desk',
    capacity: 2,
  };
  const hour = 3600e3;
  const later = (h: number) => new Date(Date.now() + h * hour).toISOString();

  /** Caller is a lead; anyone else has the role given here. */
  const roleOf = (others: MembershipRole | null) =>
    memberships.findOne.mockImplementation(
      ({
        where,
      }: {
        where: { user_id: string; role?: { value: MembershipRole[] } };
      }) => {
        const role = where.user_id === 'lead' ? MembershipRole.LEAD : others;
        // Mirror the database applying a role filter.
        if (!role || (where.role && !where.role.value.includes(role))) {
          return Promise.resolve(null);
        }
        return Promise.resolve({ role });
      },
    );

  beforeEach(async () => {
    stations = {
      findOne: jest.fn().mockResolvedValue(station),
      findAndCount: jest.fn().mockResolvedValue([[station], 1]),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: 's1', ...v })),
      delete: jest.fn(),
    };
    assignments = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: 'a1', ...v })),
      delete: jest.fn(),
    };
    events = { findOne: jest.fn().mockResolvedValue(event) };
    memberships = { findOne: jest.fn() };
    inbox = { notify: jest.fn() };
    roleOf(MembershipRole.VOLUNTEER);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VolunteersService,
        { provide: getRepositoryToken(VolunteerStation), useValue: stations },
        {
          provide: getRepositoryToken(VolunteerAssignment),
          useValue: assignments,
        },
        { provide: getRepositoryToken(Event), useValue: events },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: InboxService, useValue: inbox },
      ],
    }).compile();
    organiserTesting.membershipRepo = memberships;

    service = module.get(VolunteersService);
  });

  describe('createStation', () => {
    const dto = { name: 'Front desk', startTime: later(1), endTime: later(3) };

    it('lets organisers add a shift', async () => {
      const s = await service.createStation('e1', dto, 'lead');
      expect(s).toMatchObject({ name: 'Front desk', capacity: 1 });
    });

    it('refuses everyone else', async () => {
      await expect(service.createStation('e1', dto, 'vol')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses shifts that end before they start', async () => {
      await expect(
        service.createStation(
          'e1',
          { ...dto, startTime: later(3), endTime: later(1) },
          'lead',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('respects the club turning volunteers off', async () => {
      events.findOne.mockResolvedValue({
        ...event,
        club: { id: 'c1', settings: { modules: { volunteers: false } } },
      });
      await expect(service.createStation('e1', dto, 'lead')).rejects.toThrow(
        'turned off',
      );
    });
  });

  describe('assignVolunteer', () => {
    it('assigns a club volunteer and tells them', async () => {
      const a = await service.assignVolunteer('s1', { userId: 'vol' }, 'lead');
      expect(a).toMatchObject({ user_id: 'vol', confirmed: false });
      expect(inbox.notify).toHaveBeenCalledWith(
        'vol',
        expect.objectContaining({
          kind: 'volunteer_assigned',
          link: '/events/e1',
        }),
      );
    });

    it('refuses plain members', async () => {
      roleOf(MembershipRole.MEMBER);
      await expect(
        service.assignVolunteer('s1', { userId: 'm' }, 'lead'),
      ).rejects.toThrow(BadRequestException);
    });

    it('stops at the station capacity', async () => {
      assignments.count.mockResolvedValue(2);
      await expect(
        service.assignVolunteer('s1', { userId: 'vol' }, 'lead'),
      ).rejects.toThrow('already has 2 volunteers');
    });
  });

  describe('getStations', () => {
    it('returns people on each station without account details', async () => {
      assignments.find.mockResolvedValue([
        {
          id: 'a1',
          station_id: 's1',
          user_id: 'vol',
          notes: null,
          confirmed: true,
          user: {
            id: 'vol',
            name: 'Asha',
            avatar_url: null,
            email: 'asha@example.edu',
            failed_login_attempts: 0,
          },
        },
      ]);
      const res = await service.getStations('e1', 'lead');
      expect(res.data[0].assignments[0].user).toEqual({
        id: 'vol',
        name: 'Asha',
        avatar_url: null,
      });
    });
  });

  describe('confirmAssignment', () => {
    it('only the volunteer can confirm their shift', async () => {
      assignments.findOne.mockResolvedValue({ id: 'a1', user_id: 'vol' });
      await expect(service.confirmAssignment('a1', 'other')).rejects.toThrow(
        ForbiddenException,
      );
      const ok = await service.confirmAssignment('a1', 'vol');
      expect(ok.confirmed).toBe(true);
    });
  });
});
