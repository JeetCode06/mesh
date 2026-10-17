import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomInt } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { MembershipRole } from '../clubs/entities/club-membership.entity';
import { Achievement } from '../competitions/entities/achievement.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import { isEventOrganiser } from '../events/event-organisers';
import { InboxService } from '../inbox/inbox.service';
import {
  DrawDto,
  MatchScoreDto,
  SetupTournamentDto,
  UpdateMatchDto,
} from './dto/tournament.dto';
import { Match } from './entities/match.entity';
import { TournamentEntrant } from './entities/tournament-entrant.entity';
import { Tournament } from './entities/tournament.entity';
import {
  knockoutFirstRound,
  knockoutRoundName,
  knockoutRounds,
  roundRobin,
  standings,
} from './fixtures';

interface Candidate {
  team_id: string | null;
  user_id: string | null;
  name: string;
}

const MAX_ENTRANTS = { knockout: 256, league: 32 };
const ACTIVE = ['CONFIRMED', 'ATTENDED'];
const SCORERS = [
  MembershipRole.LEAD,
  MembershipRole.CORE,
  MembershipRole.VOLUNTEER,
];

/**
 * Sports tournaments on an event. Organisers choose knockout or league and
 * make the draw from the event's registered teams (or people); organisers
 * and volunteers keep score live; winners become achievements.
 */
@Injectable()
export class TournamentsService {
  constructor(
    @InjectRepository(Tournament)
    private readonly tournaments: Repository<Tournament>,
    @InjectRepository(TournamentEntrant)
    private readonly entrants: Repository<TournamentEntrant>,
    @InjectRepository(Match) private readonly matches: Repository<Match>,
    @InjectRepository(Event) private readonly events: Repository<Event>,
    private readonly db: DataSource,
    private readonly inbox: InboxService,
  ) {}

  // ── Organisers ──

  async setup(eventId: string, userId: string, dto: SetupTournamentDto) {
    await this.organisedEvent(eventId, userId);
    const [competition] = await this.db.query<unknown[]>(
      `SELECT 1 FROM competitions WHERE event_id = $1`,
      [eventId],
    );
    if (competition) {
      throw new ConflictException(
        'This event is already a competition with judges.',
      );
    }
    const existing = await this.tournaments.findOneBy({ event_id: eventId });
    if (existing?.finished_at) {
      throw new ConflictException('The tournament is over.');
    }
    if (existing?.drawn_at && existing.format !== dto.format) {
      throw new ConflictException(
        'The draw is made; make a new draw to change the format.',
      );
    }
    await this.tournaments.save({
      event_id: eventId,
      format: dto.format,
      sport: dto.sport?.trim() || null,
      points_win: dto.points_win ?? existing?.points_win ?? 3,
      points_draw: dto.points_draw ?? existing?.points_draw ?? 1,
      points_loss: dto.points_loss ?? existing?.points_loss ?? 0,
    });
    return this.view(eventId, userId);
  }

  /**
   * Makes the fixtures from everyone registered: teams for team events,
   * people otherwise. It can be made again until a match has been played.
   */
  async draw(eventId: string, userId: string, dto: DrawDto) {
    await this.organisedEvent(eventId, userId);
    const t = await this.mustFind(eventId);
    if (t.finished_at) throw new ConflictException('The tournament is over.');
    const [played] = await this.db.query<unknown[]>(
      `SELECT 1 FROM matches WHERE event_id = $1 AND status <> 'scheduled' AND away_id IS NOT NULL LIMIT 1`,
      [eventId],
    );
    if (played) {
      throw new ConflictException(
        'Matches have been played, so the draw is fixed.',
      );
    }
    const people = await this.candidates(eventId);
    if (people.length < 2) {
      throw new BadRequestException('At least two need to be registered.');
    }
    if (people.length > MAX_ENTRANTS[t.format]) {
      throw new BadRequestException(
        `A ${t.format} can have up to ${MAX_ENTRANTS[t.format]}.`,
      );
    }
    if (dto.shuffle) shuffle(people);

    await this.db.transaction(async (tx) => {
      await tx.delete(Match, { event_id: eventId });
      await tx.delete(TournamentEntrant, { event_id: eventId });
      const saved = await tx.save(
        people.map((p, i) =>
          tx.create(TournamentEntrant, {
            event_id: eventId,
            team_id: p.team_id,
            user_id: p.user_id,
            name: p.name.slice(0, 100),
            seed: i + 1,
          }),
        ),
      );
      const ids = saved.map((e) => e.id);
      if (t.format === 'league') await this.makeLeague(tx, eventId, ids);
      else await this.makeKnockout(tx, eventId, ids);
      await tx.update(Tournament, eventId, { drawn_at: new Date() });
    });
    return this.view(eventId, userId);
  }

  async updateMatch(matchId: string, userId: string, dto: UpdateMatchDto) {
    const match = await this.mustFindMatch(matchId);
    await this.organisedEvent(match.event_id, userId);
    if (dto.starts_at !== undefined)
      match.starts_at = dto.starts_at ? new Date(dto.starts_at) : null;
    if (dto.venue !== undefined) match.venue = dto.venue?.trim() || null;
    await this.matches.save(match);
    return this.view(match.event_id, userId);
  }

  /**
   * Declares the winners and makes them achievements: the champions and
   * runners-up of a knockout, or the top three of a league.
   */
  async finish(eventId: string, userId: string) {
    const event = await this.organisedEvent(eventId, userId);
    const t = await this.mustFind(eventId);
    if (!t.drawn_at) throw new BadRequestException('Make the draw first.');
    const all = await this.matches.find({ where: { event_id: eventId } });
    const entrants = await this.entrants.find({
      where: { event_id: eventId },
      order: { seed: 'ASC' },
    });

    let placed: string[];
    if (t.format === 'knockout') {
      const rounds = Math.max(...all.map((m) => m.round));
      const final = all.find((m) => m.round === rounds);
      if (!final || final.status !== 'finished' || !final.winner_id) {
        throw new BadRequestException('Finish the final first.');
      }
      const loser =
        final.winner_id === final.home_id ? final.away_id : final.home_id;
      placed = [final.winner_id, ...(loser ? [loser] : [])];
    } else {
      if (all.some((m) => m.status !== 'finished')) {
        throw new BadRequestException('Finish every match first.');
      }
      placed = this.table(t, entrants, all)
        .slice(0, entrants.length >= 3 ? 3 : 2)
        .map((r) => r.entrant_id);
    }

    const titles = ['Champions', 'Runners-up', 'Third place'];
    const winners: string[] = [];
    await this.db.transaction(async (tx) => {
      await tx.delete(Achievement, { event_id: eventId });
      for (const [i, id] of placed.entries()) {
        const e = entrants.find((x) => x.id === id)!;
        const people = await this.peopleOf(tx, e);
        winners.push(...people);
        await tx.save(
          tx.create(Achievement, {
            event_id: eventId,
            awarded_by_club_id: event.club_id,
            title: t.sport ? `${titles[i]}, ${t.sport}` : titles[i],
            rank: i + 1,
            team_id: e.team_id,
            user_ids: people,
          }),
        );
      }
      await tx.update(Tournament, eventId, { finished_at: new Date() });
    });
    void this.inbox.notify([...new Set(winners)], {
      kind: 'achievement',
      title: `You placed at ${event.title}`,
      body: 'Congratulations! It is on your profile now.',
      link: `/events/${eventId}`,
    });
    return this.view(eventId, userId);
  }

  // ── Scorers (organisers and volunteers) ──

  async score(matchId: string, userId: string, dto: MatchScoreDto) {
    const match = await this.mustFindMatch(matchId);
    const event = await this.mustFindEvent(match.event_id);
    if (
      !(await isEventOrganiser(this.events.manager, event, userId, SCORERS))
    ) {
      throw new ForbiddenException(
        "Only the event's organisers and volunteers keep score.",
      );
    }
    const t = await this.mustFind(match.event_id);
    if (t.finished_at) throw new ConflictException('The tournament is over.');
    if (!match.home_id || !match.away_id) {
      throw new BadRequestException('Both sides need to be known first.');
    }

    let winner: string | null = null;
    if (dto.status === 'finished' && t.format === 'knockout') {
      if (dto.home_score !== dto.away_score) {
        winner =
          dto.home_score > dto.away_score ? match.home_id : match.away_id;
      } else if (dto.winner) {
        winner = dto.winner === 'home' ? match.home_id : match.away_id;
      } else {
        throw new BadRequestException(
          'It is level: say who goes through (penalties, a toss).',
        );
      }
    }

    await this.db.transaction(async (tx) => {
      if (t.format === 'knockout' && match.winner_id !== winner) {
        await this.advance(tx, match, winner);
      }
      await tx.update(Match, match.id, {
        home_score: dto.home_score,
        away_score: dto.away_score,
        status: dto.status,
        winner_id: winner,
      });
    });
    return this.view(match.event_id, userId);
  }

  // ── Anyone ──

  /** The tournament: fixtures by round, standings for a league, the winners. */
  async view(eventId: string, viewerId?: string) {
    const event = await this.mustFindEvent(eventId);
    const manager = this.events.manager;
    const canManage = viewerId
      ? await isEventOrganiser(manager, event, viewerId)
      : false;
    if (event.status === EventStatus.DRAFT && !canManage) {
      throw new NotFoundException('Event not found');
    }
    const t = await this.tournaments.findOneBy({ event_id: eventId });
    if (!t) return { tournament: null, can_manage: canManage };
    const canScore = viewerId
      ? canManage || (await isEventOrganiser(manager, event, viewerId, SCORERS))
      : false;
    const [entrants, all] = await Promise.all([
      this.entrants.find({
        where: { event_id: eventId },
        order: { seed: 'ASC' },
      }),
      this.matches.find({
        where: { event_id: eventId },
        order: { round: 'ASC', position: 'ASC' },
      }),
    ]);
    const name = (id: string | null) =>
      id ? (entrants.find((e) => e.id === id)?.name ?? null) : null;
    const rounds = all.length ? Math.max(...all.map((m) => m.round)) : 0;
    const byRound = new Map<number, Match[]>();
    for (const m of all)
      byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]);
    const awards = t.finished_at
      ? await manager.query<
          Array<{
            title: string;
            rank: number;
            team_id: string | null;
            user_ids: string[];
          }>
        >(
          `SELECT title, rank, team_id, user_ids FROM achievements WHERE event_id = $1 ORDER BY rank`,
          [eventId],
        )
      : [];

    return {
      tournament: {
        format: t.format,
        sport: t.sport,
        points: { win: t.points_win, draw: t.points_draw, loss: t.points_loss },
        drawn_at: t.drawn_at,
        finished_at: t.finished_at,
      },
      can_manage: canManage,
      can_score: canScore,
      // Before the draw, organisers see who would be in it.
      candidates:
        canManage && !t.finished_at
          ? (await this.candidates(eventId)).map((c) => c.name)
          : undefined,
      entrants: entrants.map((e) => ({ id: e.id, name: e.name, seed: e.seed })),
      rounds: [...byRound.entries()].map(([round, ms]) => ({
        round,
        name:
          t.format === 'knockout'
            ? knockoutRoundName(round, rounds)
            : `Matchday ${round}`,
        matches: ms.map((m) => ({
          id: m.id,
          round: m.round,
          position: m.position,
          home: m.home_id ? { id: m.home_id, name: name(m.home_id) } : null,
          away: m.away_id ? { id: m.away_id, name: name(m.away_id) } : null,
          bye: t.format === 'knockout' && m.round === 1 && !m.away_id,
          home_score: m.home_score,
          away_score: m.away_score,
          status: m.status,
          winner_id: m.winner_id,
          starts_at: m.starts_at,
          venue: m.venue,
        })),
      })),
      standings:
        t.format === 'league'
          ? this.table(t, entrants, all).map((r) => ({
              ...r,
              name: name(r.entrant_id),
            }))
          : undefined,
      awards: awards.map((a) => ({ title: a.title, rank: a.rank })),
    };
  }

  // ── helpers ──

  private async makeKnockout(
    tx: EntityManager,
    eventId: string,
    ids: string[],
  ) {
    const rounds = knockoutRounds(ids.length);
    const first = knockoutFirstRound(ids);
    const rows: Partial<Match>[] = [];
    first.forEach(([home, away], position) =>
      rows.push({
        event_id: eventId,
        round: 1,
        position,
        home_id: home,
        away_id: away,
        // A bye goes straight through.
        ...(away === null
          ? { status: 'finished' as const, winner_id: home }
          : {}),
      }),
    );
    for (let round = 2; round <= rounds; round++) {
      const count = 2 ** (rounds - round);
      for (let position = 0; position < count; position++) {
        const feeders = [2 * position, 2 * position + 1].map((p) =>
          rows.find((r) => r.round === round - 1 && r.position === p),
        );
        const through = (f?: Partial<Match>) =>
          f?.status === 'finished' ? (f.winner_id ?? null) : null;
        rows.push({
          event_id: eventId,
          round,
          position,
          home_id: through(feeders[0]),
          away_id: through(feeders[1]),
        });
      }
    }
    await tx.save(rows.map((r) => tx.create(Match, r)));
  }

  private async makeLeague(tx: EntityManager, eventId: string, ids: string[]) {
    const rows = roundRobin(ids).flatMap((pairs, r) =>
      pairs.map(([home, away], position) =>
        tx.create(Match, {
          event_id: eventId,
          round: r + 1,
          position,
          home_id: home,
          away_id: away,
        }),
      ),
    );
    await tx.save(rows);
  }

  /**
   * Puts a knockout winner into their next match, replacing whoever was
   * there, unless that match has already started.
   */
  private async advance(
    tx: EntityManager,
    match: Match,
    winner: string | null,
  ) {
    const next = await tx.findOneBy(Match, {
      event_id: match.event_id,
      round: match.round + 1,
      position: Math.floor(match.position / 2),
    });
    if (!next) return; // the final
    if (next.status !== 'scheduled') {
      throw new ConflictException(
        'The next match has started, so this result is fixed.',
      );
    }
    const side = match.position % 2 === 0 ? 'home_id' : 'away_id';
    await tx.update(Match, next.id, { [side]: winner });
  }

  private table(t: Tournament, entrants: TournamentEntrant[], all: Match[]) {
    return standings(
      entrants.map((e) => e.id),
      all
        .filter(
          (m) =>
            m.status === 'finished' &&
            m.home_id &&
            m.away_id &&
            m.home_score !== null &&
            m.away_score !== null,
        )
        .map((m) => ({
          home_id: m.home_id!,
          away_id: m.away_id!,
          home_score: m.home_score!,
          away_score: m.away_score!,
        })),
      { win: t.points_win, draw: t.points_draw, loss: t.points_loss },
    );
  }

  /** Who would be in the draw, in registration order. */
  private async candidates(eventId: string): Promise<Candidate[]> {
    const event = await this.mustFindEvent(eventId);
    if (event.allow_teams) {
      const rows = await this.db.query<Array<{ id: string; name: string }>>(
        `SELECT t.id, t.name FROM teams t
           JOIN registrations r ON r.team_id = t.id AND r.status = ANY($2)
          WHERE t.event_id = $1
          GROUP BY t.id, t.name
          ORDER BY MIN(r.registered_at)`,
        [eventId, ACTIVE],
      );
      return rows.map((r) => ({ team_id: r.id, user_id: null, name: r.name }));
    }
    const rows = await this.db.query<Array<{ id: string; name: string }>>(
      `SELECT u.id, u.name FROM registrations r JOIN users u ON u.id = r.user_id
        WHERE r.event_id = $1 AND r.status = ANY($2)
        ORDER BY r.registered_at`,
      [eventId, ACTIVE],
    );
    return rows.map((r) => ({ team_id: null, user_id: r.id, name: r.name }));
  }

  private async peopleOf(tx: EntityManager, e: TournamentEntrant) {
    if (e.user_id) return [e.user_id];
    if (!e.team_id) return [];
    const rows = await tx.query<Array<{ user_id: string }>>(
      `SELECT user_id FROM team_members WHERE team_id = $1 AND status = 'ACCEPTED'`,
      [e.team_id],
    );
    return rows.map((r) => r.user_id);
  }

  private async organisedEvent(eventId: string, userId: string) {
    const event = await this.mustFindEvent(eventId);
    if (!(await isEventOrganiser(this.events.manager, event, userId))) {
      throw new ForbiddenException('Only the organisers can do this.');
    }
    return event;
  }

  private async mustFindEvent(eventId: string) {
    const event = await this.events.findOneBy({ id: eventId });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private async mustFind(eventId: string) {
    const t = await this.tournaments.findOneBy({ event_id: eventId });
    if (!t) throw new NotFoundException('This event has no tournament.');
    return t;
  }

  private async mustFindMatch(matchId: string) {
    const m = await this.matches.findOneBy({ id: matchId });
    if (!m) throw new NotFoundException('Match not found');
    return m;
  }
}

function shuffle<T>(list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
}
