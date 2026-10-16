import { InboxService } from '../inbox/inbox.service';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnnouncementsService } from './announcements.service';
import { Announcement } from './entities/announcement.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let announcements: Record<string, jest.Mock>;
  let memberships: { findOne: jest.Mock; find: jest.Mock };

  const existing = {
    id: 'ann-1',
    club_id: 'club-1',
    posted_by: 'author-1',
    title: 'Old title',
  };

  beforeEach(async () => {
    announcements = {
      findOne: jest.fn().mockResolvedValue({ ...existing }),
      findAndCount: jest.fn().mockResolvedValue([[existing], 1]),
      create: jest.fn((v: object) => v),
      save: jest.fn((v: object) => Promise.resolve({ id: 'ann-2', ...v })),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    memberships = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnouncementsService,
        { provide: InboxService, useValue: { notify: jest.fn() } },
        { provide: getRepositoryToken(Announcement), useValue: announcements },
        { provide: getRepositoryToken(ClubMembership), useValue: memberships },
        { provide: CollegesService, useValue: fakeColleges() },
      ],
    }).compile();

    service = module.get(AnnouncementsService);
  });

  describe('create', () => {
    const dto = { title: 'Meetup moved', club_id: 'club-1' };

    it('lets a lead or core member post to their club', async () => {
      memberships.findOne.mockResolvedValue({ role: MembershipRole.LEAD });

      const result = await service.create(dto, 'lead-1');

      expect(result).toMatchObject({
        posted_by: 'lead-1',
        club_id: 'club-1',
        college_id: 'college-1',
      });
    });

    it('refuses members without a posting role', async () => {
      await expect(service.create(dto, 'member-1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(announcements.save).not.toHaveBeenCalled();
    });
  });

  describe('update and remove', () => {
    it('lets the author edit', async () => {
      await service.update('ann-1', { title: 'New' }, 'author-1');
      expect(announcements.save).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'New' }),
      );
    });

    it('lets a lead of the club delete someone else’s post', async () => {
      memberships.findOne.mockResolvedValue({ role: MembershipRole.LEAD });
      await service.remove('ann-1', 'lead-1');
      expect(announcements.softDelete).toHaveBeenCalledWith('ann-1');
    });

    it('refuses anyone else', async () => {
      await expect(service.remove('ann-1', 'stranger')).rejects.toThrow(
        ForbiddenException,
      );
      expect(announcements.softDelete).not.toHaveBeenCalled();
    });

    it('reports a missing announcement', async () => {
      announcements.findOne.mockResolvedValue(null);
      await expect(service.remove('nope', 'author-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('shows authors by name without their email', async () => {
    announcements.findAndCount.mockResolvedValue([
      [
        {
          ...existing,
          author: { id: 'author-1', name: 'Asha', email: 'asha@test.edu' },
        },
      ],
      1,
    ]);
    const result = await service.findAll('club-1');
    expect(result.data[0].author).toEqual({ id: 'author-1', name: 'Asha' });
  });

  it('lists a club’s announcements newest first', async () => {
    const result = await service.findAll('club-1', 1, 20);
    expect(announcements.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { club_id: 'club-1' },
        order: { created_at: 'DESC' },
      }),
    );
    expect(result.total).toBe(1);
  });
});
