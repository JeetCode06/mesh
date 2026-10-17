import {
  knockoutFirstRound,
  knockoutRoundName,
  knockoutRounds,
  roundRobin,
  standings,
} from './fixtures';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `e${i + 1}`);

describe('knockout fixtures', () => {
  it('sizes the bracket to the next power of two', () => {
    expect(knockoutRounds(2)).toBe(1);
    expect(knockoutRounds(3)).toBe(2);
    expect(knockoutRounds(8)).toBe(3);
    expect(knockoutRounds(9)).toBe(4);
  });

  it('pairs everyone when the bracket is full', () => {
    expect(knockoutFirstRound(ids(4))).toEqual([
      ['e1', 'e2'],
      ['e3', 'e4'],
    ]);
  });

  it('gives byes to the top seeds, never two byes in one match', () => {
    for (let n = 2; n <= 33; n++) {
      const round = knockoutFirstRound(ids(n));
      expect(round).toHaveLength(2 ** knockoutRounds(n) / 2);
      const everyone = round.flat().filter(Boolean);
      expect(new Set(everyone).size).toBe(n);
      expect(round.every(([home]) => home !== null)).toBe(true);
    }
    const five = knockoutFirstRound(ids(5));
    const byes = five.filter(([, away]) => away === null).map(([h]) => h);
    expect(byes).toEqual(['e1', 'e2', 'e3']);
  });

  it('spreads byes across both halves', () => {
    const six = knockoutFirstRound(ids(6)); // 8-slot bracket, 2 byes
    const byeSlots = six.flatMap(([, away], i) => (away === null ? [i] : []));
    expect(byeSlots).toEqual([0, 2]);
    const twelve = knockoutFirstRound(ids(12)); // 16 slots, 4 byes
    const slots = twelve.flatMap(([, away], i) => (away === null ? [i] : []));
    expect(slots.some((s) => s < 4)).toBe(true);
    expect(slots.some((s) => s >= 4)).toBe(true);
  });

  it('names rounds from the final back', () => {
    expect(knockoutRoundName(3, 3)).toBe('Final');
    expect(knockoutRoundName(2, 3)).toBe('Semi-finals');
    expect(knockoutRoundName(1, 3)).toBe('Quarter-finals');
    expect(knockoutRoundName(1, 4)).toBe('Round of 16');
  });
});

describe('league fixtures', () => {
  it.each([2, 3, 4, 5, 8])('%i entrants all meet once', (n) => {
    const rounds = roundRobin(ids(n));
    const games = rounds.flat();
    expect(games).toHaveLength((n * (n - 1)) / 2);
    const met = new Set(games.map(([a, b]) => [a, b].sort().join('-')));
    expect(met.size).toBe(games.length);
    for (const round of rounds) {
      const playing = round.flat();
      expect(new Set(playing).size).toBe(playing.length);
    }
  });
});

describe('standings', () => {
  it('ranks by points, then difference, then scored', () => {
    const table = standings(
      ['a', 'b', 'c'],
      [
        { home_id: 'a', away_id: 'b', home_score: 2, away_score: 0 },
        { home_id: 'b', away_id: 'c', home_score: 1, away_score: 1 },
        { home_id: 'c', away_id: 'a', home_score: 3, away_score: 1 },
      ],
      { win: 3, draw: 1, loss: 0 },
    );
    expect(table.map((r) => r.entrant_id)).toEqual(['c', 'a', 'b']);
    expect(table[0]).toMatchObject({
      played: 2,
      won: 1,
      drawn: 1,
      points: 4,
      difference: 2,
    });
  });
});
