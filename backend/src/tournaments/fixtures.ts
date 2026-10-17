/**
 * Making fixtures. Entrants are given in seed order (best or first first);
 * functions return entrant ids, with null for a bye.
 */

/** Rounds in a knockout bracket for `n` entrants. */
export function knockoutRounds(n: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));
}

/**
 * The first round of a knockout. The bracket is the next power of two;
 * the top seeds get the byes, spread through the bracket so two byes
 * never meet and bye winners don't all land on one side.
 */
export function knockoutFirstRound(
  ids: string[],
): Array<[string, string | null]> {
  const size = 2 ** knockoutRounds(ids.length);
  const matches = size / 2;
  const byes = size - ids.length;
  const byeSlots = new Set(
    Array.from({ length: byes }, (_, i) => Math.floor((i * matches) / byes)),
  );
  const out: Array<[string, string | null]> = [];
  let next = 0;
  // Byes go to the first seeds; everyone else is paired in order.
  const byeSeeds = ids.slice(0, byes);
  const rest = ids.slice(byes);
  let b = 0;
  for (let slot = 0; slot < matches; slot++) {
    if (byeSlots.has(slot)) {
      out.push([byeSeeds[b++], null]);
    } else {
      out.push([rest[next], rest[next + 1]]);
      next += 2;
    }
  }
  return out;
}

/**
 * A league where everyone plays everyone once (the circle method). Each
 * round is a list of [home, away] pairs; with an odd number, one entrant
 * rests each round.
 */
export function roundRobin(ids: string[]): Array<Array<[string, string]>> {
  const list: Array<string | null> = [...ids];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds: Array<Array<[string, string]>> = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a === null || b === null) continue;
      // Swap sides every other round so home games are shared out.
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    // Keep the first in place and turn the rest one step.
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

/** What people call a knockout round, counting back from the final. */
export function knockoutRoundName(round: number, rounds: number): string {
  const fromEnd = rounds - round;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semi-finals';
  if (fromEnd === 2) return 'Quarter-finals';
  return `Round of ${2 ** (fromEnd + 1)}`;
}

export interface Played {
  home_id: string;
  away_id: string;
  home_score: number;
  away_score: number;
}

export interface StandingRow {
  entrant_id: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  scored: number;
  conceded: number;
  difference: number;
  points: number;
}

/**
 * A league table from finished matches: points, then score difference,
 * then scores, then seed order.
 */
export function standings(
  ids: string[],
  played: Played[],
  points: { win: number; draw: number; loss: number },
): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    ids.map((id) => [
      id,
      {
        entrant_id: id,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        scored: 0,
        conceded: 0,
        difference: 0,
        points: 0,
      },
    ]),
  );
  const add = (id: string, us: number, them: number) => {
    const row = rows.get(id);
    if (!row) return;
    row.played++;
    row.scored += us;
    row.conceded += them;
    if (us > them) {
      row.won++;
      row.points += points.win;
    } else if (us === them) {
      row.drawn++;
      row.points += points.draw;
    } else {
      row.lost++;
      row.points += points.loss;
    }
  };
  for (const m of played) {
    add(m.home_id, m.home_score, m.away_score);
    add(m.away_id, m.away_score, m.home_score);
  }
  const seed = new Map(ids.map((id, i) => [id, i]));
  return [...rows.values()]
    .map((r) => ({ ...r, difference: r.scored - r.conceded }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.difference - a.difference ||
        b.scored - a.scored ||
        seed.get(a.entrant_id)! - seed.get(b.entrant_id)!,
    );
}
