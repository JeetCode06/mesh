import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { Club } from './entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from './entities/club-membership.entity';
import { ClubFollow } from './entities/club-follow.entity';
import { CreateClubDto } from './dto/create-club.dto';
import { UserRole } from '../users/entities/user.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';
import {
  PointDispute,
  DisputeStatus,
} from '../activity-points/entities/point-dispute.entity';
import { ActivityCategory } from '../activity-points/entities/activity-point-rule.entity';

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
  ) {}

  // accept collegeId from JWT instead of trusting DTO body
  async create(
    dto: CreateClubDto,
    userId: string,
    collegeId?: string,
  ): Promise<Club> {
    try {
      const club = this.clubRepo.create({
        ...dto,
        // M21: override college_id from JWT if provided, ignore DTO value
        ...(collegeId ? { college_id: collegeId } : {}),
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

  // accept optional collegeId to scope results
  // paginated
  findAll(
    collegeId?: string,
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<Club>> {
    const where: any = {};
    if (collegeId) where.college_id = collegeId;
    return paginateRepository(
      this.clubRepo,
      { where, relations: ['college'] },
      page,
      limit,
    );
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
    userRole: string,
  ): Promise<Club> {
    const club = await this.findOne(id);
    const membership = await this.membershipRepo.findOne({
      where: { club_id: id, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership && !isAdminOrAbove(userRole as UserRole)) {
      throw new ForbiddenException('Only club leads can edit this club');
    }
    // strip college_id from DTO to prevent club migration between colleges
    const { college_id, ...safeDto } = dto as any;
    Object.assign(club, safeDto);
    return this.clubRepo.save(club);
  }

  async remove(id: string, userId: string, userRole: string): Promise<void> {
    const club = await this.findOne(id);
    const membership = await this.membershipRepo.findOne({
      where: { club_id: id, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership && !isAdminOrAbove(userRole as UserRole)) {
      throw new ForbiddenException(
        'Only club leads or admins can delete clubs',
      );
    }
    await this.clubRepo.softDelete(id);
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
        callerMembership.role !== MembershipRole.ADMIN)
    ) {
      throw new ForbiddenException(
        'Only club leads can view member confirmations',
      );
    }

    return this.disputeRepo.find({
      where: {
        club_id: clubId,
        semester,
        status: DisputeStatus.PENDING,
      },
      relations: ['student'],
      order: { created_at: 'ASC' },
    });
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
        callerMembership.role !== MembershipRole.ADMIN)
    ) {
      throw new ForbiddenException('Only club leads can verify members');
    }

    const dispute = await this.disputeRepo.findOne({
      where: { id: disputeId, club_id: clubId, status: DisputeStatus.PENDING },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');

    dispute.lead_verified = verified;
    return this.disputeRepo.save(dispute);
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
    return memberships.map((m) => ({ club: m.club, role: m.role }));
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
      membership.role === MembershipRole.LEAD ||
      membership.role === MembershipRole.ADMIN
    ) {
      throw new BadRequestException(
        'Leads and admins cannot leave — transfer your role first',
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

  async assignRole(
    clubId: string,
    targetUserId: string,
    newRole: MembershipRole,
    callerId: string,
    callerUserRole: string,
    callerCollegeId?: string,
  ): Promise<ClubMembership> {
    const targetMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: targetUserId },
      relations: ['user'],
    });
    if (!targetMembership) {
      throw new NotFoundException('User is not a member of this club');
    }

    // Verify target user is in same college
    if (
      callerCollegeId &&
      targetMembership.user?.college_id !== callerCollegeId
    ) {
      throw new ForbiddenException(
        'Cannot assign roles to users from other colleges',
      );
    }

    const callerMembership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: callerId },
    });
    const callerIsLead = callerMembership?.role === MembershipRole.LEAD;
    const callerIsAdmin = isAdminOrAbove(callerUserRole as UserRole);

    if (!callerIsLead && !callerIsAdmin) {
      throw new ForbiddenException(
        'Only club leads or admins can assign roles',
      );
    }

    // Prevent LEADs from changing other LEAD roles (only ADMINs can)
    const targetIsLead = targetMembership.role === MembershipRole.LEAD;
    if (
      callerIsLead &&
      !callerIsAdmin &&
      targetIsLead &&
      targetUserId !== callerId
    ) {
      throw new ForbiddenException('Only admins can change lead roles');
    }

    const leadAllowedRoles: MembershipRole[] = [
      MembershipRole.MEMBER,
      MembershipRole.VOLUNTEER,
    ];
    if (callerIsLead && !callerIsAdmin && !leadAllowedRoles.includes(newRole)) {
      throw new BadRequestException(
        'Club leads can only assign member or volunteer roles',
      );
    }

    if (
      targetUserId === callerId &&
      callerIsLead &&
      newRole !== MembershipRole.LEAD
    ) {
      throw new BadRequestException('You cannot change your own lead role');
    }

    targetMembership.role = newRole;
    return this.membershipRepo.save(targetMembership);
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
    return this.clubFollowRepo.find({
      where: { user_id: userId },
      relations: ['club'],
      order: { created_at: 'DESC' },
    });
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

    // Check which clubs already have a semester dispute submitted
    const alreadyClaimed = await this.disputeRepo.find({
      where: {
        user_id: userId,
        semester,
        status: DisputeStatus.PENDING,
      },
      select: ['club_id'],
    });
    const alreadyClaimedClubIds = new Set(
      alreadyClaimed
        .map((d) => d.club_id)
        .filter((id): id is string => id !== null),
    );

    return memberships
      .filter((m) => !alreadyClaimedClubIds.has(m.club_id))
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
      membership.role === MembershipRole.ADMIN;
    const activityType = isOfficer ? 'club_office_bearer' : 'club_member';
    const category = ActivityCategory.INSTITUTE;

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
