import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';
import { UserInterestCategory } from './entities/user-interest-category.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Team } from '../teams/entities/team.entity';
import { ClubFollow } from '../clubs/entities/club-follow.entity';
import { OnboardDto } from './dto/onboard.dto';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    @InjectRepository(Team)
    private readonly teamRepo: Repository<Team>,

    @InjectRepository(UserInterestCategory)
    private readonly interestRepo: Repository<UserInterestCategory>,

    @InjectRepository(ClubFollow)
    private readonly clubFollowRepo: Repository<ClubFollow>,
  ) {}

  async create(data: Partial<User>): Promise<User> {
    const user = this.userRepo.create(data);
    return this.userRepo.save(user);
  }

  // accept optional collegeId to scope results; department/batchYear/role for FA cohort filtering
  // paginated
  async findAll(
    collegeId?: string,
    page = 1,
    limit = 20,
    department?: string,
    batchYear?: number,
    role?: string,
  ): Promise<PaginatedResult<User>> {
    const where: any = {};
    if (collegeId) where.college_id = collegeId;
    if (department) where.department = department;
    if (batchYear) where.batch_year = batchYear;
    if (role) where.role = role;
    return paginateRepository(
      this.userRepo,
      {
        where,
        select: [
          'id',
          'name',
          'email',
          'role',
          'department',
          'batch_year',
          'roll_number',
          'is_verified',
          'created_at',
        ] as any,
      },
      page,
      limit,
    );
  }

  // exclude sensitive metadata from user profile response
  async findOne(id: string): Promise<User | null> {
    return this.userRepo.findOne({
      where: { id },
      select: [
        'id',
        'name',
        'email',
        'college_id',
        'avatar_url',
        'department',
        'batch_year',
        'roll_number',
        'programme',
        'role',
        'is_verified',
        'onboarding_completed',
        'token_version',
        'created_at',
        'updated_at',
      ] as any,
    });
  }

  async onboard(userId: string, dto: OnboardDto): Promise<{ message: string }> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const isStudent = !!user.programme;

    const updates: Partial<User> = {
      name: dto.name.trim(),
      onboarding_completed: true,
    };

    if (isStudent) {
      // store interest categories
      if (dto.interest_category_ids?.length) {
        await this.interestRepo.delete({ user_id: userId });
        const interests = dto.interest_category_ids.map((categoryId) =>
          this.interestRepo.create({
            user_id: userId,
            category_id: categoryId,
          }),
        );
        await this.interestRepo.save(interests);
      }

      // follow selected clubs
      if (dto.club_ids_to_follow?.length) {
        for (const clubId of dto.club_ids_to_follow) {
          const exists = await this.clubFollowRepo.findOne({
            where: { club_id: clubId, user_id: userId },
          });
          if (!exists) {
            await this.clubFollowRepo.save(
              this.clubFollowRepo.create({ club_id: clubId, user_id: userId }),
            );
          }
        }
      }
    } else {
      // non-student: set dept and promote to FA
      if (dto.department) updates.department = dto.department;
      updates.role = UserRole.FACULTY_ADVISOR;
    }

    await this.userRepo.update(userId, updates as any);
    return { message: 'Onboarding complete' };
  }

  async getInterestCategoryIds(userId: string): Promise<string[]> {
    const rows = await this.interestRepo.find({ where: { user_id: userId } });
    return rows.map((r) => r.category_id);
  }

  async findOneWithRefreshToken(id: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.refreshTokenHash')
      .where('user.id = :id', { id })
      .getOne();
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { email } });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password')
      .addSelect('user.failed_login_attempts')
      .addSelect('user.locked_until')
      .where('user.email = :email', { email })
      .getOne();
  }

  // whitelist allowed fields to prevent privilege escalation
  async update(id: string, data: Partial<User>): Promise<User> {
    const user = await this.findOne(id);
    if (!user) throw new NotFoundException('User not found');
    // Only these fields are safe for users to update themselves
    const ALLOWED_FIELDS = [
      'name',
      'avatar_url',
      'department',
      'batch_year',
    ] as const;
    const sanitized: Record<string, unknown> = {};
    ALLOWED_FIELDS.forEach((field) => {
      if (field in data) sanitized[field] = data[field as keyof typeof data];
    });

    // validate name length
    if (sanitized.name && typeof sanitized.name === 'string') {
      if (sanitized.name.length < 2 || sanitized.name.length > 100) {
        throw new BadRequestException(
          'Name must be between 2 and 100 characters',
        );
      }
      sanitized.name = sanitized.name.trim();
    }

    // validate avatar URL format
    if (sanitized.avatar_url && typeof sanitized.avatar_url === 'string') {
      try {
        new URL(sanitized.avatar_url);
      } catch {
        throw new BadRequestException('Invalid avatar URL format');
      }
    }

    Object.assign(user, sanitized);
    return this.userRepo.save(user);
  }

  async remove(id: string): Promise<void> {
    const user = await this.findOne(id);
    if (!user) throw new NotFoundException('User not found');

    const activeRegistrations = await this.registrationRepo.count({
      where: {
        user_id: id,
        status: RegistrationStatus.CONFIRMED,
      },
    });
    if (activeRegistrations > 0) {
      throw new BadRequestException(
        `Cannot delete account with ${activeRegistrations} active confirmed ticket(s). ` +
          'Cancel all registrations before deleting your account.',
      );
    }

    const captainedTeams = await this.teamRepo.count({
      where: { created_by: id },
    });
    if (captainedTeams > 0) {
      throw new BadRequestException(
        `Cannot delete account while captaining ${captainedTeams} team(s). ` +
          'Transfer or dissolve all teams before deleting your account.',
      );
    }

    // anonymize PII instead of hard delete for DPDP Act compliance.
    // Row is preserved for NAAC history, registration records, and audit trail.
    // increment token_version to invalidate all existing JWTs
    const newTokenVersion = (user.token_version ?? 0) + 1;
    await this.userRepo.update(id, {
      name: 'Deleted User',
      email: `deleted_${id}@removed.mesh`,
      password: '',
      roll_number: null,
      fcm_token: null,
      refreshTokenHash: null,
      department: null,
      is_verified: false,
      token_version: newTokenVersion,
    } as any);
  }

  async updateInternal(id: string, data: Partial<User>): Promise<void> {
    await this.userRepo.update(id, data as any);
  }

  async updateFcmToken(
    userId: string,
    token: string,
  ): Promise<{ message: string }> {
    await this.userRepo.update(userId, { fcm_token: token });
    return { message: 'FCM token updated' };
  }

  async findTokensByCollegeId(collegeId: string): Promise<string[]> {
    const users = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.fcm_token')
      .where('user.college_id = :collegeId', { collegeId })
      .andWhere('user.fcm_token IS NOT NULL')
      .getMany();

    return users.map((u) => u.fcm_token).filter((t): t is string => t !== null);
  }

  async getFcmToken(userId: string): Promise<string | null> {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.fcm_token')
      .where('user.id = :userId', { userId })
      .getOne();

    return user?.fcm_token ?? null;
  }

  // accept optional collegeId to scope cohort tokens
  async findTokensByCohort(
    department: string,
    batchYear: number,
    collegeId?: string,
  ): Promise<string[]> {
    const qb = this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.fcm_token')
      .where('user.department = :department', { department })
      .andWhere('user.batch_year = :batchYear', { batchYear })
      .andWhere('user.fcm_token IS NOT NULL');

    if (collegeId) {
      qb.andWhere('user.college_id = :collegeId', { collegeId });
    }

    const users = await qb.getMany();
    return users.map((u) => u.fcm_token).filter((t): t is string => t !== null);
  }

  async findFaTokensForCohort(
    department: string,
    batchYear: number,
  ): Promise<string[]> {
    const users = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.fcm_token')
      .innerJoin('faculty_advisors', 'fa', 'fa.user_id = user.id')
      .where('fa.department = :department', { department })
      .andWhere('fa.batch_year = :batchYear', { batchYear })
      .andWhere('user.fcm_token IS NOT NULL')
      .getMany();

    return users.map((u) => u.fcm_token).filter((t): t is string => t !== null);
  }
}
