import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Feedback } from './entities/feedback.entity';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { User, UserRole } from '../users/entities/user.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { isAdminOrAbove } from '../common/utils/role-check.util';

@Injectable()
export class FeedbackService {
  constructor(
    @InjectRepository(Feedback) private feedbackRepo: Repository<Feedback>,
    @InjectRepository(Registration)
    private registrationRepo: Repository<Registration>,
    @InjectRepository(Event) private eventRepo: Repository<Event>,
    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,
  ) {}

  async create(dto: CreateFeedbackDto, user: User): Promise<Feedback> {
    const { eventId, rating, comment } = dto;

    // verify event belongs to user's college
    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['club'],
    });
    if (!event) {
      throw new BadRequestException('Event not found');
    }
    // Prevent cross-college feedback: students can only rate events in their college
    if (user.college_id && event.college_id !== user.college_id) {
      throw new BadRequestException('You can only rate events in your college');
    }

    const registration = await this.registrationRepo.findOne({
      where: {
        user: { id: user.id },
        event: { id: eventId },
        status: RegistrationStatus.ATTENDED,
      },
    });
    if (!registration) {
      throw new BadRequestException('You can only rate events you attended.');
    }

    const existing = await this.feedbackRepo.findOne({
      where: { user: { id: user.id }, event: { id: eventId } },
    });
    if (existing) {
      throw new ConflictException('You have already rated this event.');
    }

    const feedback = this.feedbackRepo.create({
      rating,
      comment,
      user,
      event: { id: eventId } as Event,
    });
    return this.feedbackRepo.save(feedback);
  }

  // paginated
  // only LEADs of event's club can view feedback
  async findByEvent(
    eventId: string,
    page = 1,
    limit = 20,
    userId?: string,
    userRole?: UserRole,
    collegeId?: string,
  ) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.max(1, Math.min(100, limit));

    const event = await this.eventRepo.findOne({
      where: { id: eventId },
      relations: ['club'],
    });
    if (!event) {
      return {
        event_id: eventId,
        count: 0,
        avg_rating: null,
        page: safePage,
        limit: safeLimit,
        totalPages: 0,
        feedbacks: [],
      };
    }

    // Only admins or club LEADs can view feedback
    const isAdmin = userRole && isAdminOrAbove(userRole);
    if (!isAdmin && userId) {
      const membership = await this.membershipRepo.findOne({
        where: {
          user_id: userId,
          club_id: event.club_id,
          role: MembershipRole.LEAD,
        },
      });
      if (!membership) {
        throw new ForbiddenException('Only event leads can view feedback');
      }
    } else if (!isAdmin) {
      throw new ForbiddenException('Only event leads can view feedback');
    }

    // If collegeId provided, verify event belongs to that college
    if (collegeId && event.college_id !== collegeId) {
      return {
        event_id: eventId,
        count: 0,
        avg_rating: null,
        page: safePage,
        limit: safeLimit,
        totalPages: 0,
        feedbacks: [],
      };
    }

    const [feedbacks, total] = await this.feedbackRepo.findAndCount({
      where: { event: { id: eventId } },
      relations: ['user'],
      order: { created_at: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });

    const avgResult = await this.feedbackRepo
      .createQueryBuilder('f')
      .select('AVG(f.rating)', 'avg')
      .where('f.event_id = :eventId', { eventId })
      .getRawOne();

    const avgRating = avgResult?.avg
      ? Math.round(parseFloat(avgResult.avg) * 10) / 10
      : null;

    return {
      event_id: eventId,
      count: total,
      avg_rating: avgRating,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
      feedbacks: feedbacks.map((f) => ({
        id: f.id,
        rating: f.rating,
        comment: f.comment,
        user_name: f.user.name,
        created_at: f.created_at,
      })),
    };
  }
}
