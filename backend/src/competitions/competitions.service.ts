import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { In, IsNull, Repository } from 'typeorm';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { withoutTrailingSlash } from '../common/utils/url';
import { EmailService } from '../email/email.service';
import { Event } from '../events/entities/event.entity';
import { isEventOrganiser } from '../events/event-organisers';
import { InboxService } from '../inbox/inbox.service';
import { Registration } from '../registrations/entities/registration.entity';
import {
  TeamMember,
  TeamMemberStatus,
} from '../teams/entities/team-member.entity';
import { ownPrivateFile, UploadService } from '../upload/upload.service';
import {
  AddJudgeDto,
  PublishResultsDto,
  ScoreDto,
  SetupCompetitionDto,
  SubmitEntryDto,
} from './dto/competition.dto';
import { Achievement } from './entities/achievement.entity';
import { Competition, RubricCriterion } from './entities/competition.entity';
import { Judge } from './entities/judge.entity';
import { Score } from './entities/score.entity';
import { Submission } from './entities/submission.entity';

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/**
 * Hackathons and competitions. Organisers set a rubric and a deadline,
 * participants (or teams) enter, judges score through a private link, and
 * organisers publish the winners, who get achievements.
 */
@Injectable()
export class CompetitionsService {
  private readonly logger = new Logger(CompetitionsService.name);

  constructor(
    @InjectRepository(Competition)
    private readonly competitions: Repository<Competition>,
    @InjectRepository(Submission)
    private readonly submissions: Repository<Submission>,
    @InjectRepository(Judge) private readonly judges: Repository<Judge>,
    @InjectRepository(Score) private readonly scores: Repository<Score>,
    @InjectRepository(Achievement)
    private readonly achievements: Repository<Achievement>,
    @InjectRepository(Event) private readonly events: Repository<Event>,
    @InjectRepository(Registration)
    private readonly registrations: Repository<Registration>,
    @InjectRepository(TeamMember)
    private readonly teamMembers: Repository<TeamMember>,
    private readonly email: EmailService,
    private readonly inbox: InboxService,
    private readonly uploads: UploadService,
    private readonly config: ConfigService,
  ) {}

  // ── Organisers ──

  async setup(eventId: string, userId: string, dto: SetupCompetitionDto) {
    const event = await this.organisedEvent(eventId, userId);
    const [tournament] = await this.events.manager.query<unknown[]>(
      `SELECT 1 FROM tournaments WHERE event_id = $1`,
      [eventId],
    );
    if (tournament) {
      throw new ConflictException('This event is already a sports tournament.');
    }
    const existing = await this.competitions.findOneBy({ event_id: eventId });
    if (existing?.results_published_at) {
      throw new ConflictException('Results are out; the rubric is fixed now.');
    }
    // A criterion keeps its id while its label stays, so judges' marks follow
    // it when criteria are reordered; new ones get ids never used before.
    const old = existing?.rubric ?? [];
    let next = Math.max(0, ...old.map((c) => Number(c.id.slice(1)) || 0)) + 1;
    const rubric: RubricCriterion[] = dto.rubric.map((c) => {
      const label = c.label.trim();
      const same = old.find((o) => o.label === label);
      return { id: same ? same.id : `c${next++}`, label, max: c.max };
    });
    if (new Set(rubric.map((c) => c.label)).size !== rubric.length) {
      throw new BadRequestException('Give each criterion a different name.');
    }
    await this.competitions.save({
      event_id: event.id,
      rubric,
      submissions_close_at: dto.submissions_close_at
        ? new Date(dto.submissions_close_at)
        : null,
    });
    return this.organiserView(eventId, userId);
  }

  /** Everything organisers need: entries ranked, judges and progress. */
  async organiserView(eventId: string, userId: string) {
    await this.organisedEvent(eventId, userId);
    const competition = await this.competitions.findOneBy({
      event_id: eventId,
    });
    if (!competition) return { competition: null };
    const [entries, judges, scores, awards] = await Promise.all([
      this.submissions.find({
        where: { event_id: eventId },
        relations: ['team', 'submitter'],
        order: { created_at: 'ASC' },
      }),
      this.judges.find({
        where: { event_id: eventId },
        order: { created_at: 'ASC' },
      }),
      this.scores.find({
        where: { judge_id: In(await this.judgeIds(eventId)) },
      }),
      this.achievements.find({
        where: { event_id: eventId },
        order: { rank: 'ASC' },
      }),
    ]);
    const ranked = entries
      .map((s) => {
        const mine = scores.filter((sc) => sc.submission_id === s.id);
        const average = mine.length
          ? mine.reduce((sum, sc) => sum + Number(sc.total), 0) / mine.length
          : null;
        return {
          ...this.entryView(s),
          file_url: s.file_url,
          entrant: s.team?.name ?? s.submitter?.name ?? 'Entrant',
          judged_by: mine.length,
          average: average === null ? null : Math.round(average * 100) / 100,
        };
      })
      .sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
    return {
      competition: this.competitionView(competition),
      out_of: competition.rubric.reduce((sum, c) => sum + c.max, 0),
      entries: ranked,
      judges: judges.map((j) => ({
        id: j.id,
        name: j.name,
        email: j.email,
        scored: scores.filter((sc) => sc.judge_id === j.id).length,
      })),
      awards: awards.map((a) => ({
        id: a.id,
        title: a.title,
        rank: a.rank,
        submission_id: a.submission_id,
      })),
    };
  }

  /**
   * Invites a judge by email with a private link. The link is also returned
   * once, so organisers can share it another way.
   */
  async addJudge(eventId: string, userId: string, dto: AddJudgeDto) {
    const event = await this.organisedEvent(eventId, userId);
    await this.mustBeCompetition(eventId);
    const email = dto.email.trim().toLowerCase();
    if (await this.judges.exists({ where: { event_id: eventId, email } })) {
      throw new ConflictException('They are already a judge.');
    }
    const token = randomBytes(24).toString('base64url');
    const judge = await this.judges.save(
      this.judges.create({
        event_id: eventId,
        name: dto.name.trim(),
        email,
        token_hash: hashToken(token),
        invited_by: userId,
      }),
    );
    const link = `${this.webUrl()}/judge/${token}`;
    this.email
      .sendJudgeInvite(email, {
        name: judge.name,
        eventTitle: event.title,
        judgeUrl: link,
      })
      .catch((err) =>
        this.logger.warn(`Judge invite email failed: ${String(err)}`),
      );
    return { id: judge.id, name: judge.name, email: judge.email, link };
  }

  async removeJudge(eventId: string, judgeId: string, userId: string) {
    await this.organisedEvent(eventId, userId);
    await this.judges.delete({ id: judgeId, event_id: eventId });
    return this.organiserView(eventId, userId);
  }

  /**
   * Publishes the winners. They become achievements (replacing any from an
   * earlier publish), and the winners hear about it.
   */
  async publishResults(
    eventId: string,
    userId: string,
    dto: PublishResultsDto,
  ) {
    const event = await this.organisedEvent(eventId, userId);
    const competition = await this.mustBeCompetition(eventId);
    const ids = dto.awards.map((a) => a.submission_id);
    const entries = await this.submissions.find({
      where: { id: In(ids), event_id: eventId },
    });
    if (entries.length !== new Set(ids).size) {
      throw new BadRequestException(
        'Every award needs an entry from this event.',
      );
    }
    // Clubs that put a win on their page keep it when results are redone.
    const credited = new Map(
      (await this.achievements.find({ where: { event_id: eventId } })).map(
        (a) => [a.submission_id, a.club_id],
      ),
    );
    await this.achievements.delete({ event_id: eventId });
    const winners: string[] = [];
    for (const award of dto.awards) {
      const entry = entries.find((e) => e.id === award.submission_id)!;
      const people = await this.peopleOf(entry);
      winners.push(...people);
      await this.achievements.save(
        this.achievements.create({
          event_id: eventId,
          club_id: credited.get(entry.id) ?? null,
          awarded_by_club_id: event.club_id,
          title: award.title.trim(),
          rank: award.rank ?? null,
          submission_id: entry.id,
          team_id: entry.team_id,
          user_ids: people,
        }),
      );
    }
    competition.results_published_at = new Date();
    await this.competitions.save(competition);
    void this.inbox.notify([...new Set(winners)], {
      kind: 'achievement',
      title: `You placed at ${event.title}`,
      body: 'Congratulations! It is on your profile now.',
      link: `/events/${eventId}`,
    });
    return this.results(eventId);
  }

  // ── Participants ──

  /** The competition as a participant sees it, with their (team's) entry. */
  async participantView(eventId: string, userId: string) {
    const competition = await this.competitions.findOneBy({
      event_id: eventId,
    });
    if (!competition) return { competition: null };
    const event = await this.mustFindEvent(eventId);
    const registration = await this.activeRegistration(eventId, userId);
    const entry = registration
      ? await this.entryFor(eventId, userId, registration)
      : null;
    return {
      competition: this.competitionView(competition),
      registered: !!registration,
      open: this.isOpen(competition, event),
      entry: entry
        ? { ...this.entryView(entry), file_url: entry.file_url }
        : null,
    };
  }

  async submit(eventId: string, userId: string, dto: SubmitEntryDto) {
    const competition = await this.mustBeCompetition(eventId);
    const event = await this.mustFindEvent(eventId);
    if (!this.isOpen(competition, event)) {
      throw new BadRequestException('Entries are closed.');
    }
    const registration = await this.activeRegistration(eventId, userId);
    if (!registration) {
      throw new ForbiddenException('Register for the event to enter.');
    }
    const fields = {
      title: dto.title.trim(),
      summary: dto.summary?.trim() || null,
      links: dto.links ?? [],
      file_url: dto.file_url ? ownPrivateFile(dto.file_url) : null,
    };
    const existing = await this.entryFor(eventId, userId, registration);
    if (existing) {
      await this.submissions.update(existing.id, fields);
    } else {
      await this.submissions.save(
        this.submissions.create({
          event_id: eventId,
          team_id: registration.team_id ?? null,
          submitted_by: userId,
          ...fields,
        }),
      );
    }
    return this.participantView(eventId, userId);
  }

  // ── Judges (by private link) ──

  async judgeView(token: string) {
    const judge = await this.judgeFor(token);
    const competition = await this.mustBeCompetition(judge.event_id);
    const event = await this.mustFindEvent(judge.event_id);
    const [entries, mine] = await Promise.all([
      this.submissions.find({
        where: { event_id: judge.event_id },
        order: { created_at: 'ASC' },
      }),
      this.scores.find({ where: { judge_id: judge.id } }),
    ]);
    return {
      judge: { name: judge.name },
      event: { id: event.id, title: event.title },
      rubric: competition.rubric,
      locked: !!competition.results_published_at,
      // Entrants' names are left out so judging stays about the work.
      entries: await Promise.all(
        entries.map(async (s) => ({
          ...this.entryView(s),
          file_link: s.file_url
            ? await this.uploads.getSignedUrl(s.file_url, 3600)
            : null,
          my_score: mine.find((m) => m.submission_id === s.id) ?? null,
        })),
      ),
    };
  }

  async score(token: string, submissionId: string, dto: ScoreDto) {
    const judge = await this.judgeFor(token);
    const competition = await this.mustBeCompetition(judge.event_id);
    if (competition.results_published_at) {
      throw new ConflictException('Results are out; scores are final.');
    }
    const entry = await this.submissions.findOneBy({
      id: submissionId,
      event_id: judge.event_id,
    });
    if (!entry) throw new NotFoundException('Entry not found');
    const marks: Record<string, number> = {};
    let total = 0;
    for (const c of competition.rubric) {
      const value = Number(dto.marks[c.id]);
      if (!Number.isFinite(value) || value < 0 || value > c.max) {
        throw new BadRequestException(
          `Give "${c.label}" a mark from 0 to ${c.max}.`,
        );
      }
      marks[c.id] = value;
      total += value;
    }
    await this.scores.save({
      judge_id: judge.id,
      submission_id: entry.id,
      marks,
      total: total.toFixed(2),
      comment: dto.comment?.trim() || null,
    });
    return this.judgeView(token);
  }

  // ── Anyone ──

  /** Published winners: title, entry and who won it. */
  async results(eventId: string) {
    const competition = await this.competitions.findOneBy({
      event_id: eventId,
    });
    if (!competition?.results_published_at)
      return { published: false, awards: [] };
    const awards = await this.achievements.find({
      where: { event_id: eventId },
      order: { rank: 'ASC', created_at: 'ASC' },
    });
    const entries = await this.submissions.find({
      where: {
        id: In(
          awards.map((a) => a.submission_id).filter((id): id is string => !!id),
        ),
      },
      relations: ['team'],
    });
    const people: Array<{ id: string; name: string }> = awards.length
      ? await this.events.manager.query(
          `SELECT id, name FROM users WHERE id = ANY($1)`,
          [[...new Set(awards.flatMap((a) => a.user_ids))]],
        )
      : [];
    return {
      published: true,
      awards: awards.map((a) => {
        const entry = entries.find((e) => e.id === a.submission_id);
        return {
          title: a.title,
          rank: a.rank,
          entry: entry
            ? { title: entry.title, team: entry.team?.name ?? null }
            : null,
          people: a.user_ids
            .map((id) => people.find((p) => p.id === id))
            .filter((p): p is { id: string; name: string } => !!p),
        };
      }),
    };
  }

  // ── helpers ──

  private competitionView(c: Competition) {
    return {
      rubric: c.rubric,
      submissions_close_at: c.submissions_close_at,
      results_published_at: c.results_published_at,
    };
  }

  private entryView(s: Submission) {
    return {
      id: s.id,
      title: s.title,
      summary: s.summary,
      links: s.links,
      has_file: !!s.file_url,
      updated_at: s.updated_at,
    };
  }

  /** Open until the deadline, or the event's end; never after results. */
  private isOpen(c: Competition, event: Event): boolean {
    if (c.results_published_at) return false;
    const closes = c.submissions_close_at ?? event.end_time;
    return new Date() < new Date(closes);
  }

  private async organisedEvent(
    eventId: string,
    userId: string,
  ): Promise<Event> {
    const event = await this.mustFindEvent(eventId);
    if (!(await isEventOrganiser(this.events.manager, event, userId))) {
      throw new ForbiddenException('Only the organisers can do this.');
    }
    return event;
  }

  private async mustFindEvent(eventId: string): Promise<Event> {
    const event = await this.events.findOneBy({ id: eventId });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async mustBeCompetition(eventId: string): Promise<Competition> {
    const c = await this.competitions.findOneBy({ event_id: eventId });
    if (!c) throw new NotFoundException('This event is not a competition.');
    return c;
  }

  private activeRegistration(eventId: string, userId: string) {
    return this.registrations.findOne({
      where: {
        event_id: eventId,
        user_id: userId,
        status: In([RegistrationStatus.CONFIRMED, RegistrationStatus.ATTENDED]),
      },
    });
  }

  /** The entry that's theirs: their team's, or their own. */
  private entryFor(
    eventId: string,
    userId: string,
    registration: Registration,
  ) {
    return this.submissions.findOne({
      where: registration.team_id
        ? { event_id: eventId, team_id: registration.team_id }
        : { event_id: eventId, team_id: IsNull(), submitted_by: userId },
    });
  }

  /** The people an entry belongs to: the team's members, or the entrant. */
  private async peopleOf(entry: Submission): Promise<string[]> {
    if (!entry.team_id) return [entry.submitted_by];
    const members = await this.teamMembers.find({
      where: { team_id: entry.team_id, status: TeamMemberStatus.ACCEPTED },
      select: { user_id: true },
    });
    return members.map((m) => m.user_id);
  }

  private async judgeIds(eventId: string): Promise<string[]> {
    const rows = await this.judges.find({
      where: { event_id: eventId },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  private async judgeFor(token: string): Promise<Judge> {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
      throw new NotFoundException('This judging link is not valid.');
    }
    const judge = await this.judges.findOne({
      where: { token_hash: hashToken(token) },
    });
    if (!judge) throw new NotFoundException('This judging link is not valid.');
    return judge;
  }

  private webUrl(): string {
    return withoutTrailingSlash(
      this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3001',
    );
  }
}
