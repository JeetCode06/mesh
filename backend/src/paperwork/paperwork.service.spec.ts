jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { dueBefore, PaperworkService, summarise } from './paperwork.service';
import { ownPrivateFile } from '../upload/upload.service';
import { PaperworkKit } from './entities/paperwork-kit.entity';
import {
  EventPaperwork,
  PaperworkStatus,
} from './entities/event-paperwork.entity';
import { Event } from '../events/entities/event.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { User } from '../users/entities/user.entity';
import { CollegeConfigService } from '../college-config/college-config.service';
import { InboxService } from '../inbox/inbox.service';

const DAY = 24 * 3600e3;

describe('PaperworkService', () => {
  let service: PaperworkService;
  let kits: Record<string, jest.Mock>;
  let items: Record<string, jest.Mock>;
  let events: { findOne: jest.Mock };
  let memberships: Record<string, jest.Mock>;
  let inbox: { notify: jest.Mock };
  let roles: Record<string, MembershipRole>;

  const start = new Date(Date.now() + 10 * DAY);
  const event = {
    id: 'e1',
    club_id: 'c1',
    title: 'Hack Night',
    start_time: start,
    club: { id: 'c1', name: 'Robotics', settings: {} },
  };

  beforeEach(async () => {
    roles = { lead: MembershipRole.LEAD, vol: MembershipRole.VOLUNTEER };
    kits = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn() };
    items = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      update: jest.fn(),
      delete: jest.fn(),
    };
    events = { findOne: jest.fn().mockResolvedValue(event) };
    memberships = {
      findOne: jest.fn(({ where }: { where: { user_id: string } }) =>
        Promise.resolve(
          roles[where.user_id]
            ? { role: roles[where.user_id], position: null }
            : null,
        ),
      ),
      exists: jest.fn().mockResolvedValue(true),
      find: jest.fn().mockResolvedValue([{ user_id: 'lead' }]),
    };
    inbox = { notify: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaperworkService,
        { provide: getRepositoryToken(PaperworkKit), useValue: kits },
        { provide: getRepositoryToken(EventPaperwork), useValue: items },
        { provide: getRepositoryToken(Event), useValue: events },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: getRepositoryToken(User), useValue: { findOne: jest.fn() } },
        {
          provide: CollegeConfigService,
          useValue: {
            config: {
              name: 'Example',
              short_name: 'EX',
              timezone: 'UTC',
              paperwork_kits: [
                {
                  name: 'Standard',
                  items: [
                    {
                      title: 'Permission',
                      signer: 'Faculty',
                      mandatory: true,
                      lead_days: 7,
                    },
                    {
                      title: 'Security',
                      signer: 'CSO',
                      mandatory: false,
                      lead_days: 2,
                    },
                  ],
                },
              ],
            },
          },
        },
        { provide: InboxService, useValue: inbox },
        {
          provide: `PinoLogger:${PaperworkService.name}`,
          useValue: { error: jest.fn(), warn: jest.fn() },
        },
      ],
    }).compile();
    organiserTesting.membershipRepo = memberships;

    service = module.get(PaperworkService);
  });

  describe('applyKit', () => {
    it('copies the college kit with due dates before the event', async () => {
      await service.applyKit('e1', 'college:0', 'lead');
      const saved = items.save.mock.calls[0][0] as EventPaperwork[];
      expect(saved.map((i) => i.title)).toEqual(['Permission', 'Security']);
      expect(saved[0].due_at!.getTime()).toBe(start.getTime() - 7 * DAY);
      expect(saved[1].mandatory).toBe(false);
    });

    it('does not add items the event already has', async () => {
      items.find.mockResolvedValueOnce([{ title: 'permission', position: 0 }]);
      await service.applyKit('e1', 'college:0', 'lead');
      const saved = items.save.mock.calls[0][0] as EventPaperwork[];
      expect(saved.map((i) => i.title)).toEqual(['Security']);
    });

    it('is for the core team only', async () => {
      await expect(service.applyKit('e1', 'college:0', 'vol')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses another club’s private kit', async () => {
      kits.findOne.mockResolvedValue({
        id: '00000000-0000-0000-0000-000000000001',
        club_id: 'other',
        is_shared: false,
        items: [],
      });
      await expect(
        service.applyKit('e1', '00000000-0000-0000-0000-000000000001', 'lead'),
      ).rejects.toThrow('Kit not found');
    });

    it('respects the club turning paperwork off', async () => {
      events.findOne.mockResolvedValue({
        ...event,
        club: { ...event.club, settings: { modules: { paperwork: false } } },
      });
      await expect(service.applyKit('e1', 'college:0', 'lead')).rejects.toThrow(
        'turned off',
      );
    });
  });

  describe('updateItem', () => {
    const item = () => ({
      id: 'p1',
      event_id: 'e1',
      title: 'Permission',
      signer: 'Faculty',
      status: PaperworkStatus.NOT_STARTED,
      assignee_id: 'vol',
      event,
    });

    beforeEach(() => items.findOne.mockResolvedValue(item()));

    it('lets the assignee mark it signed', async () => {
      await service.updateItem('p1', { status: PaperworkStatus.SIGNED }, 'vol');
      const saved = items.save.mock.calls[0][0] as EventPaperwork;
      expect(saved.status).toBe(PaperworkStatus.SIGNED);
      expect(saved.signed_at).toBeInstanceOf(Date);
    });

    it('does not let the assignee change the signer', async () => {
      await expect(
        service.updateItem('p1', { signer: 'Anyone' }, 'vol'),
      ).rejects.toThrow('status, notes and signed copy');
    });

    it('refuses people who are neither core nor assigned', async () => {
      roles.other = MembershipRole.MEMBER;
      await expect(
        service.updateItem('p1', { notes: 'hi' }, 'other'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('tells a newly assigned member', async () => {
      roles.newbie = MembershipRole.MEMBER;
      await service.updateItem('p1', { assignee_id: 'newbie' }, 'lead');
      expect(inbox.notify).toHaveBeenCalledWith(
        'newbie',
        expect.objectContaining({ kind: 'paperwork_assigned' }),
      );
    });

    it('only accepts signed copies uploaded to Mesh', async () => {
      await expect(
        service.updateItem(
          'p1',
          { signed_scan_url: 'https://evil.example/x.pdf' },
          'vol',
        ),
      ).rejects.toThrow('through Mesh');
    });
  });

  describe('sendReminders', () => {
    const now = new Date('2026-11-10T08:00:00Z');
    const due = (over: Partial<EventPaperwork>) => ({
      id: 'p1',
      event_id: 'e1',
      title: 'Permission',
      signer: 'Faculty',
      due_at: new Date(now.getTime() - DAY),
      assignee_id: null,
      last_reminded_at: null,
      event,
      ...over,
    });

    it('nudges the assignee, or the core team when nobody is assigned', async () => {
      items.find.mockResolvedValue([
        due({ id: 'p1', assignee_id: 'vol' }),
        due({ id: 'p2' }),
      ]);
      expect(await service.sendReminders(now)).toBe(2);
      expect(inbox.notify).toHaveBeenCalledWith(
        ['vol'],
        expect.objectContaining({ title: expect.stringMatching(/^Overdue/) }),
      );
      expect(inbox.notify).toHaveBeenCalledWith(['lead'], expect.anything());
      expect(items.update).toHaveBeenCalledWith(
        { id: 'p1' },
        { last_reminded_at: now },
      );
    });

    it('waits a day between reminders', async () => {
      items.find.mockResolvedValue([
        due({ last_reminded_at: new Date(now.getTime() - 3600e3) }),
      ]);
      expect(await service.sendReminders(now)).toBe(0);
      expect(inbox.notify).not.toHaveBeenCalled();
    });
  });
});

describe('paperwork helpers', () => {
  it('counts readiness', () => {
    const past = new Date(Date.now() - DAY);
    expect(
      summarise([
        { mandatory: true, status: PaperworkStatus.SIGNED, due_at: past },
        { mandatory: true, status: PaperworkStatus.SUBMITTED, due_at: past },
        { mandatory: false, status: PaperworkStatus.NOT_STARTED, due_at: null },
      ] as EventPaperwork[]),
    ).toEqual({
      total: 3,
      signed: 1,
      mandatory_total: 2,
      mandatory_signed: 1,
      overdue: 1,
    });
  });

  it('works out due dates', () => {
    expect(dueBefore(new Date('2026-11-20T10:00:00Z'), 3).toISOString()).toBe(
      '2026-11-17T10:00:00.000Z',
    );
  });

  it('accepts only private documents from this instance', () => {
    const base = (
      process.env.API_PUBLIC_URL || 'http://localhost:3000'
    ).replace(/\/+$/, '');
    const ok = `${base}/api/v1/files/private/documents/abc.pdf`;
    expect(ownPrivateFile(ok)).toBe(ok);
    expect(() =>
      ownPrivateFile(`${base}/api/v1/files/public/images/a.png`),
    ).toThrow();
  });
});
