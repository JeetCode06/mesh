import { ConfigService } from '@nestjs/config';
import { InboxService } from '../inbox/inbox.service';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ClubsService } from './clubs.service';
import { Club } from './entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from './entities/club-membership.entity';
import { ClubFollow } from './entities/club-follow.entity';
import {
  DisputeStatus,
  PointDispute,
} from '../activity-points/entities/point-dispute.entity';
import {
  ActivityCategory,
  ActivityPointRule,
} from '../activity-points/entities/activity-point-rule.entity';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';

type Member = { club_id: string; user_id: string; role: MembershipRole };

describe('ClubsService', () => {
  let service: ClubsService;
  let members: Member[];
  let disputes: Record<string, jest.Mock>;
  let rules: { findOne: jest.Mock };
  let config: ReturnType<typeof fakeColleges>;
  let clubs: { findOne: jest.Mock; save: jest.Mock };

  const membershipRepo = {
    findOne: jest.fn(({ where }: { where: Partial<Member> }) =>
      Promise.resolve(
        members.find(
          (m) =>
            (!where.club_id || m.club_id === where.club_id) &&
            (!where.user_id || m.user_id === where.user_id) &&
            (!where.role || m.role === where.role),
        ) ?? null,
      ),
    ),
    count: jest.fn(({ where }: { where: Partial<Member> }) =>
      Promise.resolve(
        members.filter(
          (m) => m.club_id === where.club_id && m.role === where.role,
        ).length,
      ),
    ),
    save: jest.fn((m: Member) => Promise.resolve(m)),
    remove: jest.fn((m: Member) => {
      members = members.filter((x) => x !== m);
      return Promise.resolve(m);
    }),
  };

  beforeEach(async () => {
    members = [
      { club_id: 'c1', user_id: 'lead', role: MembershipRole.LEAD },
      { club_id: 'c1', user_id: 'member', role: MembershipRole.MEMBER },
    ];
    disputes = {
      findOne: jest.fn(),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve(v)),
    };
    rules = {
      findOne: jest.fn().mockResolvedValue({
        activity_type: 'club_member',
        category: ActivityCategory.INSTITUTE,
      }),
    };
    config = fakeColleges({
      activity_points: {
        membership_rules: {
          member: 'club_member',
          office_bearer: 'club_office_bearer',
        },
      },
    });

    clubs = {
      findOne: jest.fn().mockResolvedValue({
        id: 'c1',
        is_verified: false,
        settings: { tagline: 'Old', modules: { photos: true } },
      }),
      save: jest.fn((c: object) => Promise.resolve(c)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClubsService,
        { provide: InboxService, useValue: { notify: jest.fn() } },
        { provide: ConfigService, useValue: { get: jest.fn() } },
        { provide: getRepositoryToken(Club), useValue: clubs },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: membershipRepo,
        },
        { provide: getRepositoryToken(ClubFollow), useValue: {} },
        { provide: getRepositoryToken(PointDispute), useValue: disputes },
        { provide: getRepositoryToken(ActivityPointRule), useValue: rules },
        { provide: CollegesService, useValue: config },
      ],
    }).compile();

    service = module.get(ClubsService);
  });

  describe('assignRole', () => {
    it('only lets leads assign roles', async () => {
      await expect(
        service.assignRole('c1', 'member', MembershipRole.VOLUNTEER, 'member'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lets a lead make someone a co-lead', async () => {
      const result = await service.assignRole(
        'c1',
        'member',
        MembershipRole.LEAD,
        'lead',
      );
      expect(result.role).toBe(MembershipRole.LEAD);
    });

    it('stops a lead demoting another lead', async () => {
      members.push({
        club_id: 'c1',
        user_id: 'lead2',
        role: MembershipRole.LEAD,
      });
      await expect(
        service.assignRole('c1', 'lead2', MembershipRole.MEMBER, 'lead'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lets a lead step down when another lead remains', async () => {
      members.push({
        club_id: 'c1',
        user_id: 'lead2',
        role: MembershipRole.LEAD,
      });
      const result = await service.assignRole(
        'c1',
        'lead',
        MembershipRole.MEMBER,
        'lead',
      );
      expect(result.role).toBe(MembershipRole.MEMBER);
    });

    it('keeps at least one lead', async () => {
      await expect(
        service.assignRole('c1', 'lead', MembershipRole.MEMBER, 'lead'),
      ).rejects.toThrow(BadRequestException);
    });

    it('reports a target who is not a member', async () => {
      await expect(
        service.assignRole('c1', 'stranger', MembershipRole.MEMBER, 'lead'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('leaveClub', () => {
    it('lets members leave', async () => {
      await service.leaveClub('c1', 'member');
      expect(members.map((m) => m.user_id)).toEqual(['lead']);
    });

    it('stops the only lead leaving', async () => {
      await expect(service.leaveClub('c1', 'lead')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('setLeadVerified', () => {
    beforeEach(() => {
      disputes.findOne.mockResolvedValue({
        id: 'd1',
        club_id: 'c1',
        status: DisputeStatus.PENDING,
      });
    });

    it('approves a claim when the lead confirms it', async () => {
      const result = await service.setLeadVerified('c1', 'd1', 'lead', true);
      expect(result).toMatchObject({
        status: DisputeStatus.APPROVED,
        lead_verified: true,
        reviewed_by: 'lead',
      });
    });

    it('rejects a claim when the lead turns it down', async () => {
      const result = await service.setLeadVerified('c1', 'd1', 'lead', false);
      expect(result.status).toBe(DisputeStatus.REJECTED);
    });

    it('refuses anyone but a lead', async () => {
      await expect(
        service.setLeadVerified('c1', 'd1', 'member', true),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('confirmSemesterMembership', () => {
    beforeEach(() => {
      membershipRepo.findOne.mockImplementationOnce(() =>
        Promise.resolve({
          ...members[1],
          club: { name: 'Robotics' },
        } as unknown as Member),
      );
      disputes.findOne.mockResolvedValue(null);
    });

    it('opens a claim under the configured membership rule', async () => {
      const result = await service.confirmSemesterMembership(
        'member',
        'c1',
        '2026-odd',
      );
      expect(result).toMatchObject({
        claimed_activity_type: 'club_member',
        club_id: 'c1',
        semester: '2026-odd',
        status: DisputeStatus.PENDING,
      });
    });

    it('explains when the college awards no membership points', async () => {
      config.forClub.mockResolvedValue({ activity_points: null });
      await expect(
        service.confirmSemesterMembership('member', 'c1', '2026-odd'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('club settings', () => {
    it('merges a lead’s changes into the existing settings', async () => {
      const club = await service.updateSettings(
        'c1',
        { color: '#112233', modules: { funds: true } },
        'lead',
      );
      expect(club.settings).toEqual({
        tagline: 'Old',
        color: '#112233',
        modules: { photos: true, funds: true },
      });
    });

    it('refuses anyone but a lead', async () => {
      await expect(
        service.updateSettings('c1', { tagline: 'x' }, 'member'),
      ).rejects.toThrow(ForbiddenException);
      expect(clubs.save).not.toHaveBeenCalled();
    });
  });

  describe('positions', () => {
    it('lets a lead title a member, trimming blanks to none', async () => {
      const titled = await service.setPosition(
        'c1',
        'member',
        ' Treasurer ',
        'lead',
      );
      expect(titled.position).toBe('Treasurer');
      const cleared = await service.setPosition('c1', 'member', '  ', 'lead');
      expect(cleared.position).toBeNull();
    });

    it('refuses members', async () => {
      await expect(
        service.setPosition('c1', 'lead', 'Boss', 'member'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  it('records operator verification', async () => {
    const club = await service.setVerified('c1', true);
    expect(club.is_verified).toBe(true);
  });
});
