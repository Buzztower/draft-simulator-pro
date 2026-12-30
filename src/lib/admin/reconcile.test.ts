import { expect, it } from 'vitest';
import { comparePicks } from './reconcile';
import type { NflversePickRow, RealPickRow } from './types';

const theirs = (overall: number, name: string, over: Partial<NflversePickRow> = {}) => ({
  overall,
  round: 1,
  team: 'KC' as const,
  name,
  position: 'EDGE',
  school: 'Ohio St.',
  ...over,
});
const ours = (overall: number, name: string, over: Partial<RealPickRow> = {}): RealPickRow => ({
  ...theirs(overall, name),
  position: 'LB',
  school: 'Ohio State',
  prospectId: 'p',
  source: 'manual',
  ...over,
});

it('sorts picks into matching, confirmed and different', () => {
  const result = comparePicks(
    [
      ours(1, 'Cam Test'),
      ours(2, 'Al Done', { source: 'nflverse' }),
      ours(3, 'Bo Wrong'),
      ours(4, 'Cy Moved', { team: 'BUF' }),
      ours(6, 'Di Extra'),
    ],
    [
      theirs(1, 'Cameron Test Jr.'),
      theirs(2, 'Al Done'),
      theirs(3, 'Ed Right'),
      theirs(4, 'Cy Moved'),
      theirs(5, 'Flo Missed'),
    ],
  );
  // A nickname and our own position label are not worth flagging.
  expect(result.matching).toEqual([1]);
  expect(result.confirmed).toBe(1);
  expect(
    result.differences.map(({ overall, ours: a, theirs: b }) => [overall, a?.name, b?.name]),
  ).toEqual([
    [3, 'Bo Wrong', 'Ed Right'],
    [4, 'Cy Moved', 'Cy Moved'],
    [5, undefined, 'Flo Missed'],
    [6, 'Di Extra', undefined],
  ]);
});
