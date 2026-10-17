import { Event } from '../events/entities/event.entity';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, ILike } from 'typeorm';
import { Club } from './entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from './entities/club-membership.entity';
import { ClubFollow } from './entities/club-follow.entity';
import { CreateClubDto } from './dto/create-club.dto';
import { UpdateClubSettingsDto } from './dto/club-settings.dto';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';
import {
  PointDispute,
  DisputeStatus,
} from '../activity-points/entities/point-dispute.entity';
import { ActivityPointRule } from '../activity-points/entities/activity-point-rule.entity';
import { CollegesService } from '../colleges/colleges.service';
import { InboxService } from '../inbox/inbox.service';
import { User } from '../users/entities/user.entity';

const ROLE_NAMES: Record<MembershipRole, string> = {
  [MembershipRole.LEAD]: 'a lead',
  [MembershipRole.CORE]: 'core team',
  [MembershipRole.VOLUNTEER]: 'a volunteer',
  [MembershipRole.MEMBER]: 'a member',
};

@Injectable()
export class ClubsService {
  constructor(
    @InjectRepository(Club)
    private clubRepo: Repository<Club>,

    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,

    @InjectRepository(ClubFollow)
    private clubFollowRepo: Repository<ClubFollow>,

    @InjectRepository(PointDispute)
    private disputeRepo: Repository<PointDispute>,

    @InjectRepository(ActivityPointRule)
    private ruleRepo: Repository<ActivityPointRule>,

    private readonly colleges: CollegesService,
    private readonly inbox: InboxService,
    private readonly configService: ConfigService,
  ) {}

  /** Anyone can start a club; the founder becomes its first lead. */
  async create(dto: CreateClubDto, userId: string): Promise<Club> {
    // A club belongs to its founder's college.
    const founder = await this.clubRepo.manager
      .getRepository(User)
      .findOne({ where: { id: userId }, select: ['id', 'college_id'] });
    if (!founder?.college_id) {
      throw new ForbiddenException(
        'Clubs belong to a college. Sign in with your college email to start one.',
      );
    }
    await this.assertCanStartClub(userId);
    try {
      const club = this.clubRepo.create({
        ...dto,
        college_id: founder.college_id,
      });
      const saved = await this.clubRepo.save(club);
      await this.membershipRepo.save({
        club_id: saved.id,
        user_id: userId,
        role: MembershipRole.LEAD,
      });
      return saved;
    } catch (error: any) {
      if (error.code === '23505') {
        throw new ConflictException('A club with this name already exists');
      }
      throw error;
    }
  }

  /**
   * Clubs, alphabetically; `college` (a slug) narrows to one college and `q`
   * searches names.
   */
  async findAll(
    page = 1,
    limit = 20,
    college?: string,
    q?: string,
  ): Promise<PaginatedResult<Club>> {
    const result = await paginateRepository(
      this.clubRepo,
      {
        where: {
          ...(college ? { college: { slug: college } } : {}),
          ...(q ? { name: ILike(`%${q}%`) } : {}),
        },
        relations: ['college'],
        order: { name: 'ASC' },
      },
      page,
      limit,
    );
    // Only what's needed to say which college a club is at.
    for (const club of result.data) {
      if (club.college) {
        const { id, slug, short_name, name } = club.college;
        club.college = { id, slug, short_name, name } as typeof club.college;
      }
    }
    return result;
  }

  async findOne(id: string): Promise<Club> {
    const club = await this.clubRepo.findOne({
      where: { id },
      relations: ['college', 'memberships'],
    });
    if (!club) throw new NotFoundException('Club not found');
    return club;
  }

  async update(
    id: string,
    dto: Partial<CreateClubDto>,
    userId: string,
  ): Promise<Club> {
    const club = await this.findOne(id);
    const membership = await this.membershipRepo.findOne({
      where: { club_id: id, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership) {
      throw new ForbiddenException('Only club leads can edit this club');
    }
    // Only these fields; verification and settings have their own routes.
    if (dto.name !== undefined) club.name = dto.name;
    if (dto.description !== undefined) club.description = dto.description;
    if (dto.logo_url !== undefined) club.logo_url = dto.logo_url;
    return this.clubRepo.save(club);
  }

  async remove(id: string, userId: string): Promise<void> {
    await this.findOne(id);
    const membership = await this.membershipRepo.findOne({
      where: { club_id: id, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership) {
      throw new ForbiddenException('Only club leads can delete the club');
    }
    // A deleted club's events go with it, so none are left listed without a club.
    await this.clubRepo.manager.transaction(async (manager) => {
      await manager.getRepository(Event).softDelete({ club_id: id });
      await manager.getRepository(ClubMembership).softDelete({ club_id: id });
      await manager.getRepository(Club).softDelete(id);
    });
  }

  // paginated
  // Exclude sensitive user fields from member roster response
  async getMembers(clubId: string, page = 1, limit = 20) {
    const result = await paginateRepository(
      this.membershipRepo,
      {
        where: { club_id: clubId },
        relations: ['user'],
      },
      page,
      limit,
    );

    // Strip sensitive user fields from response
    return {
      ...result,
      data: result.data.map((membership: any) => ({
        ...membership,
        user: membership.user
          ? {
              id: membership.user.id,
              name: membership.user.name,
              avatar_url: membership.user.avatar_url,
              roll_number: membership.user.roll_number,
              department: membership.user.department,
              // Don't include: email, phone, password, tokens, etc.
            }
          : null,
      })),
    };
  }

  async getMemberConfirmations(
    clubId: string,
    callerId: string,
    semester: string,
  ) {
    const callerMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: callerId },
    });
    if (
      !callerMembership ||
      (callerMembership.role !== MembershipRole.LEAD &&
        callerMembership.role !== MembershipRole.CORE)
    ) {
      throw new ForbiddenException(
        'Only club leads can view member confirmations',
      );
    }

    // Every claim for the semester, decided or not, so leads can see what
    // they have confirmed. Students are shown by name and roll number only.
    const claims = await this.disputeRepo.find({
      where: { club_id: clubId, semester },
      relations: ['student'],
      order: { created_at: 'ASC' },
    });
    return claims.map((c) => ({
      ...c,
      student: c.student
        ? {
            id: c.student.id,
            name: c.student.name,
            roll_number: c.student.roll_number,
          }
        : null,
    }));
  }

  async setLeadVerified(
    clubId: string,
    disputeId: string,
    callerId: string,
    verified: boolean,
  ) {
    const callerMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: callerId },
    });
    if (
      !callerMembership ||
      (callerMembership.role !== MembershipRole.LEAD &&
        callerMembership.role !== MembershipRole.CORE)
    ) {
      throw new ForbiddenException('Only club leads can verify members');
    }

    const dispute = await this.disputeRepo.findOne({
      where: { id: disputeId, club_id: clubId, status: DisputeStatus.PENDING },
    });
    if (!dispute) throw new NotFoundException('Claim not found');

    // The lead's word is final: there is no reviewer above them.
    dispute.lead_verified = verified;
    dispute.status = verified ? DisputeStatus.APPROVED : DisputeStatus.REJECTED;
    dispute.reviewed_by = callerId;
    const saved = await this.disputeRepo.save(dispute);
    const club = await this.clubRepo.findOne({ where: { id: clubId } });
    void this.inbox.notify(dispute.user_id, {
      kind: verified ? 'claim_confirmed' : 'claim_rejected',
      title: verified
        ? `${club?.name ?? 'Your club'} confirmed your membership`
        : `${club?.name ?? 'Your club'} did not confirm your membership`,
      body: dispute.semester ? `For ${dispute.semester}.` : undefined,
      link: '/activity-points',
    });
    return saved;
  }

  // Check if user is a member of the club
  async getMembershipForUser(clubId: string, userId: string) {
    return this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId },
    });
  }

  async getMyMemberships(userId: string) {
    const memberships = await this.membershipRepo.find({
      where: { user_id: userId, deleted_at: IsNull() },
      relations: ['club'],
    });
    // Skip clubs that have since been deleted.
    return memberships
      .filter((m) => m.club)
      .map((m) => ({ club: m.club, role: m.role }));
  }

  async joinClub(clubId: string, userId: string, collegeId: string) {
    const club = await this.clubRepo.findOne({ where: { id: clubId } });
    if (!club) throw new NotFoundException('Club not found');
    if (club.college_id !== collegeId) {
      throw new BadRequestException('Club does not belong to your college');
    }
    return this.addMember(clubId, userId, MembershipRole.MEMBER);
  }

  async leaveClub(clubId: string, userId: string) {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId },
    });
    if (!membership)
      throw new NotFoundException('You are not a member of this club');
    if (
      membership.role === MembershipRole.LEAD &&
      (await this.countLeads(clubId)) <= 1
    ) {
      throw new BadRequestException(
        'You are the only lead. Make someone else a lead before leaving.',
      );
    }
    await this.membershipRepo.remove(membership);
    return { message: 'Left club successfully' };
  }

  async addMember(
    clubId: string,
    userId: string,
    role: MembershipRole = MembershipRole.MEMBER,
  ) {
    // enforce club member limits (10,000 max per club)
    const MAX_MEMBERS_PER_CLUB = 10000;
    const currentCount = await this.membershipRepo.count({
      where: { club_id: clubId },
    });

    if (currentCount >= MAX_MEMBERS_PER_CLUB) {
      throw new BadRequestException(
        `Club has reached maximum member limit of ${MAX_MEMBERS_PER_CLUB}`,
      );
    }

    try {
      return await this.membershipRepo.save({
        club_id: clubId,
        user_id: userId,
        role,
      });
    } catch (error: any) {
      if (error.code === '23505') {
        throw new ConflictException('User is already a member of this club');
      }
      throw error;
    }
  }

  /**
   * Club roles are managed by the club's own leads; there is no one above
   * them. A lead can give any role, including making someone a co-lead, and
   * can step down. Leads cannot demote each other, and a club always keeps
   * at least one lead.
   */
  async assignRole(
    clubId: string,
    targetUserId: string,
    newRole: MembershipRole,
    callerId: string,
  ): Promise<ClubMembership> {
    const callerMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: callerId },
    });
    if (callerMembership?.role !== MembershipRole.LEAD) {
      throw new ForbiddenException('Only club leads can assign roles');
    }

    const targetMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: targetUserId },
    });
    if (!targetMembership) {
      throw new NotFoundException('User is not a member of this club');
    }

    const demotingLead =
      targetMembership.role === MembershipRole.LEAD &&
      newRole !== MembershipRole.LEAD;
    if (demotingLead && targetUserId !== callerId) {
      throw new ForbiddenException(
        'Leads cannot change another lead’s role. They can step down themselves.',
      );
    }
    if (demotingLead && (await this.countLeads(clubId)) <= 1) {
      throw new BadRequestException(
        'Make someone else a lead before stepping down.',
      );
    }

    const previous = targetMembership.role;
    targetMembership.role = newRole;
    const saved = await this.membershipRepo.save(targetMembership);
    if (previous !== newRole && targetUserId !== callerId) {
      const club = await this.clubRepo.findOne({ where: { id: clubId } });
      void this.inbox.notify(targetUserId, {
        kind: 'club_role',
        title: `You're now ${ROLE_NAMES[newRole]} of ${club?.name ?? 'a club'}`,
        link: `/clubs/${clubId}`,
      });
    }
    return saved;
  }

  /** Leads set the title shown next to a member on the roster. */
  async setPosition(
    clubId: string,
    targetUserId: string,
    position: string | null,
    callerId: string,
  ): Promise<ClubMembership> {
    await this.assertLead(clubId, callerId);
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: targetUserId },
    });
    if (!membership) {
      throw new NotFoundException('User is not a member of this club');
    }
    membership.position = position?.trim() || null;
    return this.membershipRepo.save(membership);
  }

  /** Leads change their club's settings; omitted fields are kept. */
  async updateSettings(
    clubId: string,
    dto: UpdateClubSettingsDto,
    callerId: string,
  ): Promise<Club> {
    await this.assertLead(clubId, callerId);
    const club = await this.findOne(clubId);
    const current = club.settings ?? {};
    club.settings = {
      ...current,
      ...dto,
      modules: { ...current.modules, ...dto.modules },
    };
    return this.clubRepo.save(club);
  }

  /** Operators mark clubs as genuine. */
  /**
   * Keeps one person from starting clubs in bulk: a few a day is plenty.
   * Clubs deleted since still count.
   */
  private async assertCanStartClub(userId: string): Promise<void> {
    const limit = Number(
      this.configService.get<string>('MAX_NEW_CLUBS_PER_DAY') ?? 3,
    );
    const [{ count }] = await this.clubRepo.query<Array<{ count: string }>>(
      `SELECT count(*) FROM clubs c
        WHERE c.created_at > now() - interval '1 day'
          AND EXISTS (SELECT 1 FROM club_memberships m
                       WHERE m.club_id = c.id AND m.user_id = $1 AND m.role = 'lead'
                         AND m.joined_at <= c.created_at + interval '1 minute')`,
      [userId],
    );
    if (Number(count) >= limit) {
      throw new HttpException(
        `You can start up to ${limit} clubs a day. Try again tomorrow.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Clubs not yet verified, newest first, for operators to look over. */
  async listForReview() {
    return this.clubRepo.query<
      Array<{
        id: string;
        name: string;
        description: string | null;
        created_at: Date;
        college: string | null;
        college_verified: boolean | null;
        lead_id: string | null;
        lead_name: string | null;
        lead_email: string | null;
        members: string;
        events: string;
      }>
    >(`
      SELECT c.id, c.name, c.description, c.created_at,
             col.short_name AS college, col.is_verified AS college_verified,
             lead.id AS lead_id, lead.name AS lead_name, lead.email AS lead_email,
             (SELECT count(*) FROM club_memberships m WHERE m.club_id = c.id AND m.deleted_at IS NULL) AS members,
             (SELECT count(*) FROM events e WHERE e.club_id = c.id AND e.deleted_at IS NULL) AS events
        FROM clubs c
        LEFT JOIN colleges col ON col.id = c.college_id
        LEFT JOIN LATERAL (
          SELECT u.id, u.name, u.email FROM club_memberships m JOIN users u ON u.id = m.user_id
           WHERE m.club_id = c.id AND m.role = 'lead' AND m.deleted_at IS NULL
           ORDER BY m.joined_at LIMIT 1) lead ON true
       WHERE c.deleted_at IS NULL AND c.is_verified = false
       ORDER BY c.created_at DESC
       LIMIT 200`);
  }

  async setVerified(clubId: string, verified: boolean): Promise<Club> {
    const club = await this.findOne(clubId);
    club.is_verified = verified;
    return this.clubRepo.save(club);
  }

  private async assertLead(clubId: string, userId: string): Promise<void> {
    const lead = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!lead) {
      throw new ForbiddenException('Only club leads can do this');
    }
  }

  private countLeads(clubId: string): Promise<number> {
    return this.membershipRepo.count({
      where: { club_id: clubId, role: MembershipRole.LEAD },
    });
  }

  async followClub(
    clubId: string,
    userId: string,
  ): Promise<{ followed: boolean }> {
    const club = await this.clubRepo.findOne({
      where: { id: clubId, deleted_at: IsNull() },
    });
    if (!club) throw new NotFoundException('Club not found');

    const existing = await this.clubFollowRepo.findOne({
      where: { club_id: clubId, user_id: userId },
    });
    if (existing) return { followed: true };

    const follow = this.clubFollowRepo.create({
      club_id: clubId,
      user_id: userId,
    });
    await this.clubFollowRepo.save(follow);
    return { followed: true };
  }

  async unfollowClub(
    clubId: string,
    userId: string,
  ): Promise<{ unfollowed: boolean }> {
    await this.clubFollowRepo.delete({ club_id: clubId, user_id: userId });
    return { unfollowed: true };
  }

  async getFollowedClubs(userId: string): Promise<ClubFollow[]> {
    const follows = await this.clubFollowRepo.find({
      where: { user_id: userId },
      relations: ['club'],
      order: { created_at: 'DESC' },
    });
    return follows.filter((f) => f.club);
  }

  async isFollowing(clubId: string, userId: string): Promise<boolean> {
    const count = await this.clubFollowRepo.count({
      where: { club_id: clubId, user_id: userId },
    });
    return count > 0;
  }

  async getFollowerCount(clubId: string): Promise<number> {
    return this.clubFollowRepo.count({ where: { club_id: clubId } });
  }

  async getFollowerUserIds(clubId: string): Promise<string[]> {
    const follows = await this.clubFollowRepo.find({
      where: { club_id: clubId },
      select: ['user_id'],
    });
    return follows.map((f) => f.user_id);
  }

  // ── Semester membership confirmation ──────────────────────────────────────
  // Returns clubs where the user is an active member but has not yet submitted
  // a membership claim for the given semester. Called on login to surface the
  // "Are you still in X?" notification.

  async getPendingMembershipConfirmations(
    userId: string,
    semester: string,
  ): Promise<{ club: Club; role: MembershipRole }[]> {
    const memberships = await this.membershipRepo.find({
      where: { user_id: userId, deleted_at: IsNull() },
      relations: ['club'],
    });

    if (memberships.length === 0) return [];

    // Any claim for this semester, pending or decided, means no prompt.
    const alreadyClaimed = await this.disputeRepo.find({
      where: { user_id: userId, semester },
      select: ['club_id'],
    });
    const alreadyClaimedClubIds = new Set(
      alreadyClaimed
        .map((d) => d.club_id)
        .filter((id): id is string => id !== null),
    );

    return memberships
      .filter((m) => m.club && !alreadyClaimedClubIds.has(m.club_id))
      .map((m) => ({ club: m.club, role: m.role }));
  }

  async confirmSemesterMembership(
    userId: string,
    clubId: string,
    semester: string,
  ): Promise<PointDispute> {
    const membership = await this.membershipRepo.findOne({
      where: { user_id: userId, club_id: clubId, deleted_at: IsNull() },
      relations: ['club'],
    });
    if (!membership) {
      throw new NotFoundException('You are not an active member of this club.');
    }

    // prevent double submission
    const existing = await this.disputeRepo.findOne({
      where: {
        user_id: userId,
        club_id: clubId,
        semester,
        status: DisputeStatus.PENDING,
      },
    });
    if (existing) {
      throw new ConflictException(
        `Membership already confirmed for semester ${semester}.`,
      );
    }

    const isOfficer =
      membership.role === MembershipRole.LEAD ||
      membership.role === MembershipRole.CORE;
    const configured = (await this.colleges.forClub(clubId)).activity_points
      ?.membership_rules;
    const activityType = isOfficer
      ? configured?.office_bearer
      : configured?.member;
    if (!activityType) {
      throw new BadRequestException(
        'This college does not award points for club membership.',
      );
    }
    const rule = await this.ruleRepo.findOne({
      where: {
        activity_type: activityType,
        college_id: membership.club.college_id,
      },
    });
    if (!rule) {
      throw new BadRequestException('Membership points are not configured.');
    }
    const category = rule.category;

    const dispute = this.disputeRepo.create({
      user_id: userId,
      activity_details: `${membership.club.name} - ${isOfficer ? 'Office bearer' : 'Member'} - ${semester}`,
      proof_url: '',
      claimed_activity_type: activityType,
      category,
      semester,
      club_id: clubId,
      status: DisputeStatus.PENDING,
    });
    return this.disputeRepo.save(dispute);
  }
}
