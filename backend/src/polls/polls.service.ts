import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, Not } from 'typeorm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Poll } from './entities/poll.entity';
import { PollVote } from './entities/poll-vote.entity';
import { CreatePollDto } from './dto/create-poll.dto';
import { CastVoteDto } from './dto/cast-vote.dto';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';
import { assertModuleEnabled, ClubModule } from '../clubs/club-settings';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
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

  async create(dto: CreatePollDto, userId: string): Promise<Poll> {
    const event = await this.eventRepo.findOne({
      where: { id: dto.eventId },
      relations: ['club'],
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId);
    assertModuleEnabled(event.club?.settings, ClubModule.POLLS);

    const poll = this.pollRepo.create({
      event_id: dto.eventId,
      created_by: userId,
      question: dto.question,
      options: dto.options,
      is_active: false,
    });

    return this.pollRepo.save(poll);
  }

  async activate(pollId: string, userId: string): Promise<Poll> {
    const poll = await this.findPollOrFail(pollId);
    const event = await this.eventRepo.findOne({
      where: { id: poll.event_id },
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId);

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

  async deactivate(pollId: string, userId: string): Promise<Poll> {
    const poll = await this.findPollOrFail(pollId);
    const event = await this.eventRepo.findOne({
      where: { id: poll.event_id },
    });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId);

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

  async getPollsForEvent(eventId: string, userId: string): Promise<Poll[]> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    await this.assertClubLead(event.club_id, userId);

    const polls = await this.pollRepo.find({
      where: { event_id: eventId },
      order: { created_at: 'ASC' },
    });
    return Promise.all(
      polls.map(async (p) => ({ ...p, results: await this.buildResults(p) })),
    );
  }

  /**
   * The poll running right now, for someone at the event. Results are shown
   * once they have voted, so early votes don't sway the rest.
   */
  async getActiveForAttendee(eventId: string, userId: string) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    const attending = await this.registrationRepo.exists({
      where: {
        event_id: eventId,
        user_id: userId,
        status: In([RegistrationStatus.CONFIRMED, RegistrationStatus.ATTENDED]),
      },
    });
    if (!attending) return null;

    const poll = await this.pollRepo.findOne({
      where: { event_id: eventId, is_active: true },
    });
    if (!poll) return null;

    const vote = await this.voteRepo.findOne({
      where: { poll_id: poll.id, user_id: userId },
    });
    return {
      id: poll.id,
      question: poll.question,
      options: poll.options,
      my_vote: vote?.option_index ?? null,
      results: vote ? await this.buildResults(poll) : null,
    };
  }

  async remove(pollId: string, userId: string): Promise<void> {
    const poll = await this.findPollOrFail(pollId);
    const event = await this.eventRepo.findOne({
      where: { id: poll.event_id },
    });
    if (!event) throw new NotFoundException('Event not found');
    await this.assertClubLead(event.club_id, userId);
    await this.pollRepo.delete({ id: pollId });
    if (poll.is_active) {
      this.pollsGateway.broadcastPollClosed(
        poll.event_id,
        pollId,
        await this.buildResults(poll),
      );
    }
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

  private async assertClubLead(clubId: string, userId: string): Promise<void> {
    const membership = await this.membershipRepo.findOne({
      where: { club_id: clubId, user_id: userId, role: In(CORE_ROLES) },
    });
    if (!membership) {
      throw new ForbiddenException(
        'Only the club leads and core team can do this.',
      );
    }
  }
}
