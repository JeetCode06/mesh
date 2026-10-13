import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Not } from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Poll } from './entities/poll.entity';
import { PollVote } from './entities/poll-vote.entity';
import { CreatePollDto } from './dto/create-poll.dto';
import { CastVoteDto } from './dto/cast-vote.dto';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { UserRole } from '../users/entities/user.entity';
import { PollsGateway, PollResults } from './polls.gateway';

@Injectable()
export class PollsService {
  constructor(
    @InjectRepository(Poll)
    private readonly pollRepo: Repository<Poll>,

    @InjectRepository(PollVote)
    private readonly voteRepo: Repository<PollVote>,

    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,

    @InjectRepository(Registration)
    private readonly registrationRepo: Repository<Registration>,

    @InjectRepository(ClubMembership)
    private readonly membershipRepo: Repository<ClubMembership>,

    private readonly pollsGateway: PollsGateway,

    @InjectPinoLogger(PollsService.name)
    private readonly logger: PinoLogger,
  ) {}

  async create(
    dto: CreatePollDto,
    userId: string,
    userRole: UserRole,
  ): Promise<Poll> {
    const event = await this.eventRepo.findOne({ where: { id: dto.eventId } });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId, userRole);

    const poll = this.pollRepo.create({
      event_id: dto.eventId,
      created_by: userId,
      question: dto.question,
      options: dto.options,
      is_active: false,
    });

    return this.pollRepo.save(poll);
  }

  async activate(
    pollId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<Poll> {
    const poll = await this.findPollOrFail(pollId);
    const event = await this.eventRepo.findOne({
      where: { id: poll.event_id },
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId, userRole);

    await this.pollRepo.update(
      { event_id: poll.event_id, is_active: true, id: Not(pollId) },
      { is_active: false },
    );

    poll.is_active = true;
    const saved = await this.pollRepo.save(poll);

    this.pollsGateway.broadcastPollActivated(poll.event_id, {
      pollId: saved.id,
      question: saved.question,
      options: saved.options,
    });

    return saved;
  }

  async deactivate(
    pollId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<Poll> {
    const poll = await this.findPollOrFail(pollId);
    const event = await this.eventRepo.findOne({
      where: { id: poll.event_id },
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId, userRole);

    poll.is_active = false;
    const saved = await this.pollRepo.save(poll);

    const finalResults = await this.buildResults(saved);
    this.pollsGateway.broadcastPollClosed(poll.event_id, pollId, finalResults);

    return saved;
  }

  async vote(
    pollId: string,
    dto: CastVoteDto,
    userId: string,
  ): Promise<{ message: string }> {
    const poll = await this.findPollOrFail(pollId);

    if (!poll.is_active) {
      throw new BadRequestException('This poll is not currently active.');
    }

    if (dto.optionIndex >= poll.options.length) {
      throw new BadRequestException(
        `Invalid option index. This poll has ${poll.options.length} options (0–${poll.options.length - 1}).`,
      );
    }

    const registration = await this.registrationRepo.findOne({
      where: [
        {
          event_id: poll.event_id,
          user_id: userId,
          status: RegistrationStatus.CONFIRMED,
        },
        {
          event_id: poll.event_id,
          user_id: userId,
          status: RegistrationStatus.ATTENDED,
        },
      ],
    });
    if (!registration) {
      throw new ForbiddenException(
        'You must be a confirmed attendee of this event to vote.',
      );
    }

    try {
      const voteEntry = this.voteRepo.create({
        poll_id: pollId,
        user_id: userId,
        option_index: dto.optionIndex,
      });
      await this.voteRepo.save(voteEntry);
    } catch (err: unknown) {
      const pg = err as { code?: string };
      if (pg.code === '23505') {
        throw new ConflictException('You have already voted in this poll.');
      }
      throw err;
    }

    void this.buildResults(poll)
      .then((results) => {
        this.pollsGateway.broadcastVoteUpdate(poll.event_id, results);
      })
      .catch((err: unknown) => {
        this.logger.warn(
          { err, pollId },
          'Failed to build results for vote_update broadcast',
        );
      });

    return { message: 'Vote cast successfully.' };
  }

  async getResults(pollId: string): Promise<PollResults> {
    const poll = await this.findPollOrFail(pollId);
    return this.buildResults(poll);
  }

  async getPollsForEvent(
    eventId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<Poll[]> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId, userRole);

    return this.pollRepo.find({
      where: { event_id: eventId },
      order: { created_at: 'ASC' },
    });
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async findPollOrFail(pollId: string): Promise<Poll> {
    const poll = await this.pollRepo.findOne({ where: { id: pollId } });
    if (!poll) throw new NotFoundException('Poll not found');
    return poll;
  }

  /**
   * uses SQL GROUP BY aggregate instead of loading all vote rows
   * into memory. With 2000+ voters this prevents memory exhaustion.
   */
  private async buildResults(poll: Poll): Promise<PollResults> {
    const tallies = new Array<number>(poll.options.length).fill(0);

    const rows: Array<{ option_index: number; count: string }> =
      await this.voteRepo
        .createQueryBuilder('v')
        .select('v.option_index', 'option_index')
        .addSelect('COUNT(*)', 'count')
        .where('v.poll_id = :pollId', { pollId: poll.id })
        .groupBy('v.option_index')
        .getRawMany();

    let total = 0;
    for (const row of rows) {
      const idx = Number(row.option_index);
      const cnt = parseInt(row.count, 10);
      if (idx < tallies.length) {
        tallies[idx] = cnt;
      }
      total += cnt;
    }

    return {
      pollId: poll.id,
      question: poll.question,
      options: poll.options.map((text, i) => ({
        text,
        votes: tallies[i],
        percentage: total > 0 ? Math.round((tallies[i] / total) * 100) : 0,
      })),
      total_votes: total,
      is_active: poll.is_active,
    };
  }

  private async assertClubLead(
    clubId: string,
    userId: string,
    userRole: UserRole,
  ): Promise<void> {
    if (userRole === UserRole.ADMIN || userRole === UserRole.SUPERADMIN) return;

    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: MembershipRole.LEAD },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only club leads or admins can perform this action.',
      );
    }
  }
}
