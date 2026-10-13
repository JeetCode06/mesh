import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Feedback } from './entities/feedback.entity';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { User } from '../users/entities/user.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';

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

  async create(dto: CreateFeedbackDto, user: User) {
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
      user: { id: user.id } as User,
      event: { id: eventId } as Event,
    });
    const saved = await this.feedbackRepo.save(feedback);
    return {
      id: saved.id,
      rating: saved.rating,
      comment: saved.comment ?? null,
      created_at: saved.created_at,
    };
  }

  /** Whether the caller can rate an event, and their rating if they left one. */
  async findMine(eventId: string, userId: string) {
    const [attended, mine] = await Promise.all([
      this.registrationRepo.exists({
        where: {
          event_id: eventId,
          user_id: userId,
          status: RegistrationStatus.ATTENDED,
        },
      }),
      this.feedbackRepo.findOne({
        where: { event_id: eventId, user_id: userId },
      }),
    ]);
    return {
      attended,
      feedback: mine
        ? {
            id: mine.id,
            rating: mine.rating,
            comment: mine.comment ?? null,
            created_at: mine.created_at,
          }
        : null,
    };
  }

  // paginated; the organising club's core team only
  async findByEvent(eventId: string, page = 1, limit = 20, userId?: string) {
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

    // Only the organising club's leads can view feedback
    if (userId) {
      const membership = await this.membershipRepo.findOne({
        where: {
          user_id: userId,
          club_id: event.club_id,
          role: In(CORE_ROLES),
        },
      });
      if (!membership) {
        throw new ForbiddenException(
          'Only the organising club’s core team can see feedback.',
        );
      }
    } else {
      throw new ForbiddenException(
        'Only the organising club’s core team can see feedback.',
      );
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

    const breakdown: Array<{ rating: string; count: string }> =
      await this.feedbackRepo
        .createQueryBuilder('f')
        .select('f.rating', 'rating')
        .addSelect('COUNT(*)', 'count')
        .where('f.event_id = :eventId', { eventId })
        .groupBy('f.rating')
        .getRawMany();
    const distribution = [1, 2, 3, 4, 5].map((r) =>
      Number(breakdown.find((b) => Number(b.rating) === r)?.count ?? 0),
    );

    const avgRating = avgResult?.avg
      ? Math.round(parseFloat(avgResult.avg) * 10) / 10
      : null;

    return {
      event_id: eventId,
      count: total,
      avg_rating: avgRating,
      distribution,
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
