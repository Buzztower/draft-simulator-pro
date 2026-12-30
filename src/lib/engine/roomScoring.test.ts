import { describe, expect, it } from 'vitest';
import { picksThrough, RULES, scoreRoom, type MockedPick, type RealPick } from './roomScoring';

const real = (
  overall: number,
  team: RealPick['team'],
  prospectId: string | null,
  position = 'QB',
): RealPick => ({ overall, round: Math.ceil(overall / 32), team, prospectId, position });

const mocked = (
  overall: number,
  team: MockedPick['team'],
  prospectId: string,
  over: Partial<MockedPick> = {},
): MockedPick => ({
  overall,
  round: Math.ceil(overall / 32),
  team,
  prospectId,
  position: 'WR',
  ...over,
});

const only = (pick: MockedPick, draft: RealPick[]) =>
  scoreRoom([{ entry: 'Ana', picks: [pick] }], draft).standings[0]!;
/** Picks 1 to n by a team nobody mocks, with players nobody mocked. */
const filler = (n: number, except: RealPick[] = []) => [
  ...except,
  ...Array.from({ length: n }, (_, i) => i + 1)
    .filter((overall) => !except.some((pick) => pick.overall === overall))
    .map((overall) => real(overall, 'SEA', null, 'K')),
];

describe('one pick', () => {
  it('uses the points in the rules', () => {
    expect(Object.values(RULES).map((rule) => rule.points)).toEqual([25, 18, 12, 8, 5]);
  });

  it.each([
    ['player, team and pick', real(10, 'KC', 'p'), 'slot', 25],
    ['player and team, next pick', real(11, 'KC', 'p'), 'team', 18],
    ['player and team, rounds apart', real(200, 'KC', 'p'), 'team', 18],
    ['same pick, another team', real(10, 'BUF', 'p'), 'near', 12],
    ['5 picks later', real(15, 'BUF', 'p'), 'near', 12],
    ['5 picks earlier', real(5, 'BUF', 'p'), 'near', 12],
    ['6 picks later, same round', real(16, 'BUF', 'p'), 'round', 8],
    ['another round', real(40, 'BUF', 'p'), null, 0],
  ] as const)('%s', (_, pick, rule, points) => {
    expect(only(mocked(10, 'KC', 'p'), [pick]).outcomes[0]).toMatchObject({ rule, points });
  });

  it('counts five picks across a round boundary', () => {
    expect(only(mocked(31, 'KC', 'p'), [real(36, 'BUF', 'p')]).total).toBe(12);
  });

  it('gives 5 for the right position by the same team at the same pick', () => {
    const pick = mocked(10, 'KC', 'p');
    expect(only(pick, [real(10, 'KC', 'x', 'WR')]).outcomes[0]!.rule).toBe('position');
    expect(only(pick, [real(10, 'KC', 'x', 'OT')]).total).toBe(0);
    expect(only(pick, [real(10, 'BUF', 'x', 'WR')]).total).toBe(0);
    expect(only(pick, [real(11, 'KC', 'x', 'WR')]).total).toBe(0);
  });

  it('takes the best rule and never adds two together', () => {
    // The player went a round later, and the team took the same position here.
    const draft = [real(10, 'KC', 'x', 'WR'), real(40, 'BUF', 'p', 'WR')];
    expect(only(mocked(10, 'KC', 'p'), draft).total).toBe(5);
    expect(only(mocked(10, 'KC', 'p'), [draft[0]!, real(20, 'BUF', 'p', 'WR')]).total).toBe(8);
  });

  it('scores nothing for a pick made after the draft began', () => {
    const score = only(mocked(1, 'KC', 'p', { late: true }), [real(1, 'KC', 'p')]);
    expect(score).toMatchObject({ total: 0, bestCall: null, whiff: null });
  });
});

describe('a room', () => {
  it('ranks by total, and equals share a place', () => {
    const { standings } = scoreRoom(
      [
        { entry: 'Cal', picks: [mocked(3, 'NYJ', 'c')] },
        { entry: 'Ana', picks: [mocked(1, 'KC', 'a')] },
        { entry: 'Ben', picks: [mocked(2, 'BUF', 'b')] },
        { entry: 'Dee', picks: [] },
      ],
      [real(1, 'KC', 'a'), real(2, 'BUF', 'b'), real(3, 'NYJ', 'x', 'WR')],
    );
    expect(standings.map(({ entry, place, total }) => [place, entry, total])).toEqual([
      [1, 'Ana', 25],
      [1, 'Ben', 25],
      [3, 'Cal', 5],
      [4, 'Dee', 0],
    ]);
  });

  it('gives the crystal ball to the best call, and the later one between equals', () => {
    const score = scoreRoom(
      [
        { entry: 'Ana', picks: [mocked(1, 'KC', 'a')] },
        { entry: 'Ben', picks: [mocked(2, 'BUF', 'b'), mocked(90, 'BUF', 'z')] },
      ],
      [real(1, 'KC', 'a'), real(2, 'BUF', 'b')],
    );
    expect(score.crystalBall).toMatchObject({ by: 'Ben', outcome: { points: 25 } });
    expect(score.biggestWhiff).toBeNull();
  });

  it('does not hand out a crystal ball for a right position', () => {
    const score = scoreRoom(
      [{ entry: 'Ana', picks: [mocked(1, 'KC', 'a')] }],
      [real(1, 'KC', 'x', 'WR')],
    );
    expect(score.standings[0]!.total).toBe(5);
    expect(score.crystalBall).toBeNull();
  });

  it('finds the whiff that wasted the most draft value', () => {
    const score = scoreRoom(
      [
        { entry: 'Ana', picks: [mocked(2, 'KC', 'fell'), mocked(60, 'KC', 'late')] },
        { entry: 'Ben', picks: [mocked(20, 'BUF', 'never')] },
      ],
      filler(100, [real(70, 'DAL', 'fell')]),
    );
    expect(score.through).toBe(100);
    expect(score.biggestWhiff).toMatchObject({
      by: 'Ana',
      outcome: { pick: { overall: 2 }, went: { overall: 70 } },
    });
    // Someone still waiting has fallen at least as far as the draft has got.
    expect(score.standings.find(({ entry }) => entry === 'Ben')!.whiff).toMatchObject({
      pick: { overall: 20 },
      went: null,
    });
  });

  it('never calls it a whiff when the player went early or could still go', () => {
    const early = mocked(90, 'KC', 'early');
    expect(only(early, filler(100, [real(3, 'DAL', 'early')])).whiff).toBeNull();
    const waiting = mocked(10, 'KC', 'waiting');
    expect(only(waiting, filler(14)).whiff).toBeNull();
    expect(only(waiting, filler(15)).whiff).not.toBeNull();
  });

  it('is empty before the draft', () => {
    expect(scoreRoom([], [])).toEqual({
      standings: [],
      crystalBall: null,
      biggestWhiff: null,
      through: 0,
    });
  });
});

it('stops counting at the first missing pick', () => {
  expect(picksThrough([real(2, 'KC', null), real(1, 'KC', null), real(4, 'KC', null)])).toBe(2);
  expect(picksThrough([real(2, 'KC', null)])).toBe(0);
});
