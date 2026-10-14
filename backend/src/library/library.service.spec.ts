jest.mock('../events/event-organisers', () =>
  jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
);
import { organiserTesting } from '../events/event-organisers.testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { LibraryService } from './library.service';
import {
  LibraryTemplate,
  LibraryUse,
} from './entities/library-template.entity';
import { PaperworkKit } from '../paperwork/entities/paperwork-kit.entity';
import { CertificateTemplate } from '../certificates/entities/certificate-template.entity';
import { Event } from '../events/entities/event.entity';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { UploadService } from '../upload/upload.service';

describe('LibraryService', () => {
  let service: LibraryService;
  let templates: Record<string, jest.Mock>;
  let uses: Record<string, jest.Mock>;
  let kits: Record<string, jest.Mock>;
  let certs: Record<string, jest.Mock>;
  let events: Record<string, jest.Mock>;
  let roles: Record<string, Record<string, MembershipRole>>;

  const event = {
    id: 'e1',
    club_id: 'robotics',
    title: 'Hack Night',
    start_time: new Date('2026-11-20T10:00:00Z'),
    end_time: new Date('2026-11-20T13:00:00Z'),
    description: 'Build things',
    capacity: 40,
    price: 100,
    is_online: false,
    visibility: 'public',
    requires_approval: false,
    allow_teams: true,
    max_team_size: 3,
    registration_form: [],
    category_id: null,
  };

  beforeEach(async () => {
    roles = {
      roboLead: { robotics: MembershipRole.LEAD },
      designCore: { design: MembershipRole.CORE },
      designMember: { design: MembershipRole.MEMBER },
    };
    templates = {
      save: jest.fn((v: object) => Promise.resolve({ id: 't1', ...v })),
      create: jest.fn((v: object) => v),
      findOne: jest.fn(),
      delete: jest.fn(),
    };
    uses = {
      upsert: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(0),
      })),
    };
    kits = {
      findOne: jest.fn(),
      save: jest.fn((v: object) => Promise.resolve({ id: 'k9', ...v })),
      create: jest.fn((v: object) => v),
    };
    certs = {
      findOne: jest.fn(),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      create: jest.fn((v: object) => ({ ...v })),
    };
    events = { findOne: jest.fn().mockResolvedValue(event), update: jest.fn() };
    const memberships = {
      findOne: jest.fn(
        ({ where }: { where: { club_id: string; user_id: string } }) => {
          const role = roles[where.user_id]?.[where.club_id];
          return Promise.resolve(role ? { role } : null);
        },
      ),
      exists: jest.fn(
        ({ where }: { where: { club_id: string; user_id: string } }) =>
          Promise.resolve(
            CORE_ROLES.includes(roles[where.user_id]?.[where.club_id]),
          ),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LibraryService,
        { provide: getRepositoryToken(LibraryTemplate), useValue: templates },
        { provide: getRepositoryToken(LibraryUse), useValue: uses },
        { provide: getRepositoryToken(PaperworkKit), useValue: kits },
        { provide: getRepositoryToken(CertificateTemplate), useValue: certs },
        { provide: getRepositoryToken(Event), useValue: events },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        {
          provide: UploadService,
          useValue: {
            getSignedUrl: jest.fn().mockResolvedValue('https://signed'),
          },
        },
      ],
    }).compile();
    organiserTesting.membershipRepo = memberships;
    service = module.get(LibraryService);
    templates.findOne.mockImplementation(() =>
      Promise.resolve({
        id: 't1',
        club_id: 'robotics',
        club: { id: 'robotics', name: 'Robotics' },
        ...templates.save.mock.calls.at(-1)?.[0],
      }),
    );
  });

  it('publishes an event format: everything but when and where', async () => {
    await service.publish(
      'robotics',
      { kind: 'event_format', name: 'Hack night', event_id: 'e1' },
      'roboLead',
    );
    const content = templates.save.mock.calls[0][0].content;
    expect(content).toMatchObject({
      duration_minutes: 180,
      price: 100,
      allow_teams: true,
      max_team_size: 3,
    });
    expect(content).not.toHaveProperty('title');
    expect(content).not.toHaveProperty('start_time');
  });

  it('validates forms before publishing', async () => {
    await expect(
      service.publish(
        'robotics',
        { kind: 'form', name: 'Empty', questions: [] },
        'roboLead',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('only shares a club’s own kits', async () => {
    kits.findOne.mockResolvedValue(null);
    await expect(
      service.publish(
        'robotics',
        {
          kind: 'paperwork_kit',
          name: 'Kit',
          kit_id: '00000000-0000-0000-0000-000000000001',
        },
        'roboLead',
      ),
    ).rejects.toThrow('no such kit');
  });

  it('publishing is for the core team', async () => {
    await expect(
      service.publish(
        'design',
        {
          kind: 'form',
          name: 'F',
          questions: [{ id: 'a', label: 'A', type: 'short_text' }],
        },
        'designMember',
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('using a kit copies it into the club and counts the club once', async () => {
    templates.findOne.mockResolvedValue({
      id: 't1',
      kind: 'paperwork_kit',
      club_id: 'robotics',
      name: 'Campus event',
      description: null,
      content: {
        items: [
          { title: 'Permission', signer: 'HOD', mandatory: true, lead_days: 3 },
        ],
      },
    });
    const out = await service.use('t1', { club_id: 'design' }, 'designCore');
    expect(out).toEqual({ kit_id: 'k9' });
    expect(kits.save).toHaveBeenCalledWith(
      expect.objectContaining({ club_id: 'design', name: 'Campus event' }),
    );
    expect(uses.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ template_id: 't1', club_id: 'design' }),
      ['template_id', 'club_id'],
    );
  });

  it('a certificate design goes onto an event the user organises', async () => {
    templates.findOne.mockResolvedValue({
      id: 't2',
      kind: 'certificate',
      club_id: 'robotics',
      content: {
        image_url: 'certificate-templates/a.png',
        width: 2000,
        height: 1400,
        fields: [],
      },
    });
    await expect(
      service.use('t2', { club_id: 'design' }, 'designCore'),
    ).rejects.toThrow('Choose the event');
    // designCore doesn't organise e1 (a Robotics event)
    await expect(
      service.use('t2', { club_id: 'design', event_id: 'e1' }, 'designCore'),
    ).rejects.toThrow(ForbiddenException);
    await service.use(
      't2',
      { club_id: 'robotics', event_id: 'e1' },
      'roboLead',
    );
    expect(certs.save).toHaveBeenCalledWith(
      expect.objectContaining({
        template_image_url: 'certificate-templates/a.png',
        template_width: 2000,
      }),
    );
  });

  it('only the publishing club takes a template down', async () => {
    templates.findOne.mockResolvedValue({ id: 't1', club_id: 'robotics' });
    await expect(service.remove('t1', 'designCore')).rejects.toThrow(
      'Only the club that shared it',
    );
    await service.remove('t1', 'roboLead');
    expect(templates.delete).toHaveBeenCalledWith({ id: 't1' });
  });
});
