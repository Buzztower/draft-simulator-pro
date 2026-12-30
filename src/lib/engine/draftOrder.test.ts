import { describe, expect, it } from 'vitest';
import { TEAMS } from '@/lib/draft/teams';
import {
  buildDraftOrder,
  League,
  roundOrder,
  type GameType,
  type LeagueGame,
  type LeagueTeam,
  type OrderedTeam,
} from './draftOrder';
import fixture from './fixtures/draft-order.json';

type Score = number | null;
const seasons = fixture.map((entry) => ({
  ...entry,
  games: (entry.games as [GameType, string, string, Score, Score][]).map(
    ([gameType, home, away, homeScore, awayScore]): LeagueGame => ({
      gameType,
      home,
      away,
      homeScore,
      awayScore,
    }),
  ),
}));
const season = (year: number) => seasons.find((s) => s.season === year)!;
const originals = (games: LeagueGame[], round = 1) =>
  buildDraftOrder({ teams: TEAMS, games })
    .filter((slot) => slot.round === round)
    .map((slot) => slot.originalTeam);

describe('agreement with the Python pipeline', () => {
  it.each(seasons)('gives the same $season order', ({ games, trades, extras, slots }) => {
    const order = buildDraftOrder({
      teams: TEAMS,
      games,
      trades: trades.map((t) => ({
        round: t.round,
        originalTeam: t.original_team,
        toTeam: t.to_team,
      })),
      extras: extras.map((e) => ({
        round: e.round,
        positionInRound: e.position_in_round,
        originalTeam: e.original_team,
        toTeam: e.to_team,
      })),
    });
    expect(
      order.map((s) => [
        s.round,
        s.originalTeam,
        s.currentTeam,
        s.isCompensatory,
        s.isProjected,
        s.sourceNote,
      ]),
    ).toEqual(slots);
    expect(order.map((s) => s.overallPick)).toEqual(order.map((_, i) => i + 1));
  });
});

describe('agreement with the real 2025 draft', () => {
  const { games } = season(2024);

  it('matches the first round before draft-night trades', () => {
    expect(originals(games).join(' ')).toBe(
      'TEN CLE NYG NE JAX LV NYJ CAR NO CHI SF DAL MIA IND ATL ARI ' +
        'CIN SEA TB DEN PIT LAC GB MIN HOU LAR BAL DET WAS BUF KC PHI',
    );
  });

  it('rotates tied clubs in round 2', () => {
    // TEN, CLE and NYG all finished 3-14.
    expect(originals(games, 2).slice(0, 3)).toEqual(['CLE', 'NYG', 'TEN']);
    expect(originals(games, 3).slice(0, 3)).toEqual(['NYG', 'TEN', 'CLE']);
    expect(originals(games, 4).slice(0, 3)).toEqual(['TEN', 'CLE', 'NYG']);
  });
});

describe('playoff ordering', () => {
  const order = originals(season(2024).games);
  const losers = (type: GameType) =>
    season(2024)
      .games.filter((g) => g.gameType === type)
      .map((g) => (g.homeScore! < g.awayScore! ? g.home : g.away))
      .toSorted();

  it.each([
    ['WC', 18, 24],
    ['DIV', 24, 28],
    ['CON', 28, 30],
    ['SB', 30, 31],
  ] as const)('puts clubs that lost in the %s round at picks %i to %i', (type, from, to) => {
    expect(order.slice(from, to).toSorted()).toEqual(losers(type));
  });

  it('marks settled and unsettled picks', () => {
    const projected = (games: LeagueGame[]) =>
      buildDraftOrder({ teams: TEAMS, games }).map((s) => s.isProjected);
    // Finished season: only rounds 4 to 7 wait for compensatory picks.
    expect(projected(season(2024).games)).toEqual(Array.from({ length: 224 }, (_, i) => i >= 96));
    // After the wild card round, 18 non-playoff clubs and 6 losers are settled.
    expect(projected(season(2025).games).slice(0, 32)).toEqual(
      Array.from({ length: 32 }, (_, i) => i >= 24),
    );
    expect(projected(season(2026).games).every(Boolean)).toBe(true);
  });

  it('ignores playoff games that are scheduled but not played', () => {
    const { games } = season(2025);
    const next: LeagueGame = {
      gameType: 'DIV',
      home: originals(games)[31]!,
      away: originals(games)[24]!,
      homeScore: null,
      awayScore: null,
    };
    expect(originals([...games, next])).toEqual(originals(games));
  });

  it('works before any game is played', () => {
    const games = season(2026).games.map((g) => ({ ...g, homeScore: null, awayScore: null }));
    expect(new Set(originals(games)).size).toBe(32);
  });
});

/** Tiny leagues where one step decides. "A1>B1 20-10" means A1 won at home. */
function league(teams: Record<string, string>, results: string[]) {
  const list: LeagueTeam[] = Object.entries(teams).map(([code, place]) => {
    const [conference, division] = place.split(' ') as [string, string];
    return { code, conference, division };
  });
  const games = results.map((line): LeagueGame => {
    const [, home, away, homeScore, awayScore] = /^(\w+)>(\w+)(?: (\d+)-(\d+))?$/.exec(line)!;
    return {
      gameType: 'REG',
      home: home!,
      away: away!,
      homeScore: Number(homeScore ?? 20),
      awayScore: Number(awayScore ?? 10),
    };
  });
  const order = new League(list, games).firstRound();
  return {
    order,
    codes: order.map((t) => t.code),
    of: (c: string) => order.find((t) => t.code === c)!,
  };
}

describe('tiebreakers', () => {
  it('gives a two-way tie to the easier schedule', () => {
    // A and B are 1-1. A played X (2-0 otherwise) and B played Y (0-2 otherwise).
    const { codes, of } = league(
      { A: 'AFC East', B: 'AFC East', X: 'NFC East', Y: 'NFC West', Z: 'NFC West' },
      ['X>A', 'A>Z', 'Y>B', 'B>Z', 'X>Y', 'X>Z'],
    );
    expect(of('A').winPct).toBe(of('B').winPct);
    expect(of('B').sos).toBeLessThan(of('A').sos);
    expect(codes.indexOf('B')).toBeLessThan(codes.indexOf('A'));
  });

  it('orders a three-way tie by schedule, not head to head', () => {
    const { codes, of } = league(
      { A: 'AFC East', B: 'AFC East', C: 'AFC East', X: 'NFC East', Y: 'NFC East', Z: 'NFC East' },
      ['A>B', 'B>C', 'C>A', 'A>X', 'X>A', 'B>Y', 'Y>B', 'C>Z', 'Z>C', 'X>Y', 'X>Z', 'Y>Z'],
    );
    expect([of('A').winPct, of('B').winPct, of('C').winPct]).toEqual([0.5, 0.5, 0.5]);
    expect(codes.filter((c) => 'ABC'.includes(c))).toEqual(['C', 'B', 'A']);
  });

  it('counts a tied game as half a win', () => {
    expect(league({ A: 'AFC East', B: 'AFC East' }, ['A>B 17-17']).of('A').winPct).toBe(0.5);
  });

  it('lets the head-to-head loser pick first inside a division', () => {
    const { codes } = league({ A: 'AFC East', B: 'AFC East', X: 'NFC East', Y: 'NFC East' }, [
      'B>A',
      'A>X',
      'Y>B',
      'X>Y',
    ]);
    expect(codes.indexOf('A')).toBeLessThan(codes.indexOf('B'));
  });

  it('uses a clean sweep for three clubs from different divisions', () => {
    // A beat B and C. All three finish 2-2 against schedules of equal strength.
    const teams = { A: 'AFC East', B: 'AFC West', C: 'AFC North', X: 'NFC East', Y: 'NFC West' };
    const swept = league(teams, [
      'A>B',
      'A>C',
      'X>A',
      'Y>A',
      'B>X',
      'B>Y',
      'C>X',
      'C>Y',
      'X>B',
      'Y>C',
    ]);
    expect(swept.of('A').winPct).toBe(0.5);
    const tied = swept.codes.filter((c) => 'ABC'.includes(c));
    expect(tied.at(-1)).toBe('A');
  });

  it('puts a club swept by the others first', () => {
    const { order } = league(
      { A: 'AFC East', B: 'AFC West', C: 'AFC North', X: 'NFC East', Y: 'NFC West' },
      ['B>A', 'C>A', 'A>X', 'A>Y', 'X>B', 'Y>C'],
    );
    const tied = order.filter((t) => t.winPct === 0.5 && 'ABC'.includes(t.code));
    expect(tied[0]!.code).toBe('A');
  });

  it('compares clubs across conferences head to head', () => {
    const { codes, of } = league(
      { A: 'AFC East', B: 'NFC East', X: 'AFC West', Y: 'NFC West', Z: 'NFC West' },
      ['A>B', 'X>A', 'B>Y', 'X>Z', 'Z>X', 'Y>Z', 'Y>Z'],
    );
    expect([of('A').winPct, of('A').sos]).toEqual([of('B').winPct, of('B').sos]);
    expect(codes.indexOf('B')).toBeLessThan(codes.indexOf('A'));
  });

  it('falls through to points when records say nothing', () => {
    const { codes } = league({ A: 'AFC East', B: 'NFC East', X: 'AFC West', Y: 'NFC West' }, [
      'A>X 30-10',
      'B>Y 20-10',
    ]);
    expect(codes.indexOf('B')).toBeLessThan(codes.indexOf('A'));
  });

  it('says when only a coin toss is left', () => {
    const { order } = league({ A: 'AFC East', B: 'NFC East' }, ['A>B 10-10']);
    expect(order.map((t) => t.note !== null)).toEqual([true, true]);
    expect(order.map((t) => t.code)).toEqual(['B', 'A']);
  });
});

describe('roundOrder', () => {
  const team = (code: string, tier: OrderedTeam['tier'], winPct: number): OrderedTeam => ({
    code,
    tier,
    winPct,
    sos: 0.5,
    note: null,
  });

  it('never rotates across playoff results', () => {
    const first = [team('A', 0, 0.6), team('B', 0, 0.6), team('C', 1, 0.6), team('D', 1, 0.6)];
    expect(roundOrder(first, 2).map((t) => t.code)).toEqual(['B', 'A', 'D', 'C']);
    expect(roundOrder(first, 3)).toEqual(first);
  });
});

describe('traded and extra picks', () => {
  const { games } = season(2024);

  it('moves ownership but keeps the slot', () => {
    const plain = buildDraftOrder({ teams: TEAMS, games });
    const traded = buildDraftOrder({
      teams: TEAMS,
      games,
      trades: [{ round: 1, originalTeam: 'TEN', toTeam: 'NYG' }],
    });
    expect(traded[0]).toEqual({ ...plain[0], currentTeam: 'NYG', sourceNote: 'From TEN' });
    expect(traded.slice(1)).toEqual(plain.slice(1));
  });

  it('adds extra picks at the end of their round, in order', () => {
    const order = buildDraftOrder({
      teams: TEAMS,
      games,
      extras: [
        { round: 3, positionInRound: 2, originalTeam: 'SF', toTeam: null },
        { round: 3, positionInRound: 1, originalTeam: 'MIN', toTeam: 'NE' },
      ],
    });
    expect(order).toHaveLength(226);
    expect(order[96]).toMatchObject({ overallPick: 97, currentTeam: 'NE', sourceNote: 'From MIN' });
    expect(order[97]).toMatchObject({ overallPick: 98, currentTeam: 'SF', isCompensatory: true });
    expect(order[98]).toMatchObject({ round: 4, isProjected: false });
  });
});
