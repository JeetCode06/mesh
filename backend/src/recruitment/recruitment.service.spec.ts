import { IntegrationsService } from '../integrations/integrations.service';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { RecruitmentService } from './recruitment.service';
import {
  ApplicationPeriod,
  ApplicationPeriodStatus,
} from './entities/application-period.entity';
import { Application, ApplicationStatus } from './entities/application.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';
import { Club } from '../clubs/entities/club.entity';

const form = [
  { id: 'why', label: 'Why join?', type: 'long_text', required: true },
  {
    id: 'team',
    label: 'Team',
    type: 'single_choice',
    required: true,
    options: ['Design', 'Code'],
  },
];

describe('RecruitmentService', () => {
  let service: RecruitmentService;
  let periods: Record<string, jest.Mock>;
  let applications: Record<string, jest.Mock>;
  let memberships: Record<string, jest.Mock>;
  let inbox: { notify: jest.Mock };
  let clubs: { findOne: jest.Mock };

  const openPeriod = {
    id: 'p1',
    club_id: 'c1',
    title: 'Fresher intake',
    status: ApplicationPeriodStatus.OPEN,
    opens_at: new Date(Date.now() - 86400e3),
    closes_at: new Date(Date.now() + 86400e3),
    max_applicants: null,
    application_form: form,
  };

  beforeEach(async () => {
    periods = {
      findOne: jest.fn().mockResolvedValue(openPeriod),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: 'p1', ...v })),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    applications = {
      findOne: jest.fn(),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: 'a1', ...v })),
      count: jest.fn().mockResolvedValue(0),
    };
    memberships = {
      findOne: jest.fn().mockResolvedValue({ role: MembershipRole.LEAD }),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve(v)),
    };
    inbox = { notify: jest.fn() };
    clubs = {
      findOne: jest.fn().mockResolvedValue({ id: 'c1', settings: {} }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RecruitmentService,
        { provide: getRepositoryToken(ApplicationPeriod), useValue: periods },
        { provide: getRepositoryToken(Application), useValue: applications },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: getRepositoryToken(Club), useValue: clubs },
        { provide: InboxService, useValue: inbox },
        { provide: IntegrationsService, useValue: { emit: jest.fn() } },
        {
          provide: `PinoLogger:${RecruitmentService.name}`,
          useValue: { warn: jest.fn(), error: jest.fn(), log: jest.fn() },
        },
      ],
    }).compile();

    service = module.get(RecruitmentService);
  });

  const dates = {
    opens_at: new Date().toISOString(),
    closes_at: new Date(Date.now() + 7 * 86400e3).toISOString(),
  };

  describe('createPeriod', () => {
    it('validates and stores the form', async () => {
      const period = await service.createPeriod(
        'c1',
        { title: 'Intake', application_form: form, ...dates },
        'lead-1',
      );
      expect(period.application_form).toHaveLength(2);
    });

    it('refuses a broken form', async () => {
      await expect(
        service.createPeriod(
          'c1',
          {
            title: 'Intake',
            application_form: [
              { id: 'x', label: 'X', type: 'single_choice', options: ['only'] },
            ],
            ...dates,
          },
          'lead-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('is for the leads and core team only', async () => {
      memberships.findOne.mockResolvedValue(null);
      await expect(
        service.createPeriod(
          'c1',
          { title: 'I', application_form: [], ...dates },
          'someone',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('apply', () => {
    it('stores validated answers', async () => {
      const application = await service.apply(
        'p1',
        { answers: { why: ' Robots ', team: 'Code', extra: 'dropped' } },
        'u1',
      );
      expect(application.answers).toEqual({ why: 'Robots', team: 'Code' });
    });

    it('refuses incomplete answers', async () => {
      await expect(
        service.apply('p1', { answers: { why: 'Robots' } }, 'u1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses applications when the club turned recruitment off', async () => {
      clubs.findOne.mockResolvedValue({
        id: 'c1',
        settings: { modules: { recruitment: false } },
      });
      await expect(
        service.apply('p1', { answers: { why: 'x', team: 'Code' } }, 'u1'),
      ).rejects.toThrow('recruitment turned off');
    });

    it('refuses applications after the deadline', async () => {
      periods.findOne.mockResolvedValue({
        ...openPeriod,
        closes_at: new Date(Date.now() - 1000),
      });
      await expect(
        service.apply('p1', { answers: { why: 'x', team: 'Code' } }, 'u1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateApplicationStatus', () => {
    beforeEach(() => {
      applications.findOne.mockResolvedValue({
        id: 'a1',
        user_id: 'u1',
        status: ApplicationStatus.PENDING,
        reviewer_note: null,
        period: openPeriod,
      });
    });

    it('accepting makes the applicant a member and tells them', async () => {
      memberships.findOne
        .mockResolvedValueOnce({ role: MembershipRole.LEAD }) // caller check
        .mockResolvedValueOnce(null); // applicant not yet a member
      await service.updateApplicationStatus(
        'a1',
        { status: ApplicationStatus.ACCEPTED },
        'lead-1',
      );
      expect(memberships.save).toHaveBeenCalledWith(
        expect.objectContaining({
          club_id: 'c1',
          user_id: 'u1',
          role: MembershipRole.MEMBER,
        }),
      );
      expect(inbox.notify).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({ kind: 'application_accepted' }),
      );
    });

    it('rejecting tells the applicant without adding them', async () => {
      await service.updateApplicationStatus(
        'a1',
        { status: ApplicationStatus.REJECTED },
        'lead-1',
      );
      expect(memberships.save).not.toHaveBeenCalled();
      expect(inbox.notify).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({ kind: 'application_rejected' }),
      );
    });
  });
});
