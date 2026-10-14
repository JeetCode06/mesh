import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CohostsService } from './cohosts.service';
import { EventCohost } from './entities/event-cohost.entity';
import { Event } from './entities/event.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';

describe('CohostsService', () => {
  let service: CohostsService;
  let cohosts: Record<string, jest.Mock>;
  let inbox: { notify: jest.Mock };
  /** user → club → role */
  let roles: Record<string, Record<string, MembershipRole>>;

  const event = { id: 'e1', club_id: 'host', title: 'Hack Night' };

  beforeEach(async () => {
    roles = {
      hostLead: { host: MembershipRole.LEAD },
      partnerCore: { partner: MembershipRole.CORE },
      partnerMember: { partner: MembershipRole.MEMBER },
    };
    cohosts = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      delete: jest.fn(),
    };
    inbox = { notify: jest.fn() };
    const coreRoles = [MembershipRole.LEAD, MembershipRole.CORE];
    const memberships = {
      // core clubs of a user, or core users of a club
      find: jest.fn(
        ({ where }: { where: { user_id?: string; club_id?: string } }) => {
          if (where.user_id) {
            const mine = roles[where.user_id] ?? {};
            return Promise.resolve(
              Object.entries(mine)
                .filter(([, r]) => coreRoles.includes(r))
                .map(([club_id]) => ({ club_id })),
            );
          }
          return Promise.resolve(
            Object.entries(roles)
              .filter(([, clubs]) => coreRoles.includes(clubs[where.club_id!]))
              .map(([user_id]) => ({ user_id })),
          );
        },
      ),
      exists: jest.fn(
        ({ where }: { where: { user_id: string; club_id: string } }) =>
          Promise.resolve(
            coreRoles.includes(roles[where.user_id]?.[where.club_id]),
          ),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CohostsService,
        { provide: getRepositoryToken(EventCohost), useValue: cohosts },
        {
          provide: getRepositoryToken(Event),
          useValue: { findOne: jest.fn().mockResolvedValue(event) },
        },
        {
          provide: getRepositoryToken(Club),
          useValue: {
            findOne: jest.fn(({ where }: { where: { id: string } }) =>
              Promise.resolve({
                id: where.id,
                name: where.id === 'host' ? 'Robotics' : 'Design Club',
              }),
            ),
          },
        },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: InboxService, useValue: inbox },
      ],
    }).compile();
    service = module.get(CohostsService);
  });

  it('the host’s core team invites another club, whose core team hears about it', async () => {
    await service.invite('e1', 'partner', 'hostLead');
    expect(cohosts.save).toHaveBeenCalledWith(
      expect.objectContaining({
        event_id: 'e1',
        club_id: 'partner',
        invited_by: 'hostLead',
      }),
    );
    expect(inbox.notify).toHaveBeenCalledWith(
      ['partnerCore'],
      expect.objectContaining({ kind: 'cohost_invite', link: '/events/e1' }),
    );
  });

  it('nobody else can invite', async () => {
    await expect(
      service.invite('e1', 'partner', 'partnerCore'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('a club can’t be invited twice or co-host its own event', async () => {
    cohosts.findOne.mockResolvedValue({ status: 'invited' });
    await expect(service.invite('e1', 'partner', 'hostLead')).rejects.toThrow(
      ConflictException,
    );
    await expect(service.invite('e1', 'host', 'hostLead')).rejects.toThrow(
      'already hosting',
    );
  });

  it('only the invited club’s core team accepts', async () => {
    cohosts.findOne.mockResolvedValue({
      id: 'c1',
      status: 'invited',
      club_id: 'partner',
    });
    await expect(
      service.accept('e1', 'partner', 'partnerMember'),
    ).rejects.toThrow(ForbiddenException);
    await service.accept('e1', 'partner', 'partnerCore');
    expect(cohosts.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'accepted' }),
    );
    expect(inbox.notify).toHaveBeenCalledWith(
      ['hostLead'],
      expect.objectContaining({ kind: 'cohost_accepted' }),
    );
  });

  it('either side can end it; others can’t', async () => {
    cohosts.findOne.mockResolvedValue({
      id: 'c1',
      status: 'accepted',
      club_id: 'partner',
    });
    await service.remove('e1', 'partner', 'partnerCore');
    await service.remove('e1', 'partner', 'hostLead');
    expect(cohosts.delete).toHaveBeenCalledTimes(2);
    await expect(
      service.remove('e1', 'partner', 'partnerMember'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('outsiders see accepted co-hosts only', async () => {
    cohosts.find.mockResolvedValue([
      {
        club_id: 'partner',
        status: 'accepted',
        club: { id: 'partner', name: 'Design Club' },
      },
      {
        club_id: 'other',
        status: 'invited',
        club: { id: 'other', name: 'Music' },
      },
    ]);
    const view = await service.list('e1', 'partnerMember');
    expect(view.can_invite).toBe(false);
    expect(view.cohosts.map((c) => c.club.name)).toEqual(['Design Club']);
    expect((await service.list('e1', 'hostLead')).cohosts).toHaveLength(2);
  });
});
