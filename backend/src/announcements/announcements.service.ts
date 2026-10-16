import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Announcement } from './entities/announcement.entity';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';
import { CollegesService } from '../colleges/colleges.service';

/** Authors are shown by name only; never leak their email. */
function publicView(a: Announcement): Announcement {
  const author = a.author as { id: string; name: string } | null | undefined;
  return {
    ...a,
    author: author ? { id: author.id, name: author.name } : null,
  } as Announcement;
}

/** Roles that may post to a club's feed. */
const POSTER_ROLES = [MembershipRole.LEAD, MembershipRole.CORE];

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectRepository(Announcement)
    private announcementRepo: Repository<Announcement>,
    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,
    private readonly colleges: CollegesService,
    private readonly inbox: InboxService,
  ) {}

  async create(
    dto: CreateAnnouncementDto,
    userId: string,
  ): Promise<Announcement> {
    await this.assertCanPost(dto.club_id, userId);
    const college = await this.colleges.forClub(dto.club_id);
    const announcement = this.announcementRepo.create({
      ...dto,
      posted_by: userId,
      college_id: college.id,
    });
    const saved = await this.announcementRepo.save(announcement);
    this.notifyMembers(saved, userId).catch(() => undefined);
    return saved;
  }

  private async notifyMembers(a: Announcement, authorId: string) {
    const members = await this.membershipRepo.find({
      where: { club_id: a.club_id },
      relations: ['club'],
    });
    await this.inbox.notify(
      members.map((m) => m.user_id).filter((id) => id !== authorId),
      {
        kind: 'announcement',
        title: `${members[0]?.club?.name ?? 'Your club'}: ${a.title}`,
        body: a.body?.slice(0, 200),
        link: `/clubs/${a.club_id}`,
      },
    );
  }

  async findAll(clubId?: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [data, total] = await this.announcementRepo.findAndCount({
      where: clubId ? { club_id: clubId } : {},
      order: { created_at: 'DESC' },
      relations: ['author', 'club'],
      skip,
      take: limit,
    });

    return {
      data: data.map(publicView),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<Announcement> {
    const a = await this.announcementRepo.findOne({
      where: { id },
      relations: ['author', 'club'],
    });
    if (!a) throw new NotFoundException('Announcement not found');
    return publicView(a);
  }

  /** The author, or a current lead of the club, may edit. */
  async update(
    id: string,
    dto: UpdateAnnouncementDto,
    userId: string,
  ): Promise<Announcement> {
    const announcement = await this.findOne(id);
    await this.assertCanManage(announcement, userId);
    Object.assign(announcement, dto);
    return this.announcementRepo.save(announcement);
  }

  /** The author, or a current lead of the club, may delete. */
  async remove(id: string, userId: string): Promise<void> {
    const announcement = await this.findOne(id);
    await this.assertCanManage(announcement, userId);
    await this.announcementRepo.softDelete(id);
  }

  private async assertCanPost(clubId: string, userId: string): Promise<void> {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: In(POSTER_ROLES) },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only club leads and core members can post announcements',
      );
    }
  }

  private async assertCanManage(
    announcement: Announcement,
    userId: string,
  ): Promise<void> {
    if (announcement.posted_by === userId) return;
    const lead = await this.membershipRepo.findOne({
      where: {
        club_id: announcement.club_id,
        user_id: userId,
        role: MembershipRole.LEAD,
      },
    });
    if (!lead) {
      throw new ForbiddenException(
        'Only the author or a club lead can change this announcement',
      );
    }
  }
}
