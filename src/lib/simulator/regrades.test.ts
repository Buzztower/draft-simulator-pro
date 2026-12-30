import { expect, it } from 'vitest';
import { gradeTimeline } from './regrades';

const draftDay = { letter: 'B', score: 80 } as const;

it('leaves room for seasons that have not happened', () => {
  expect(gradeTimeline(2027, draftDay, [])).toEqual([
    { label: 'Draft day', grade: draftDay, season: null, inProgress: false },
    { label: 'Year 1', grade: null, season: 2027, inProgress: false },
    { label: 'Year 2', grade: null, season: 2028, inProgress: false },
    { label: 'Year 3', grade: null, season: 2029, inProgress: false },
  ]);
});

it('puts each regrade under its season', () => {
  const timeline = gradeTimeline(2023, null, [
    { season: 2025, letter: 'C', score: 65, inProgress: true },
    { season: 2023, letter: 'A', score: 91 },
  ]);
  expect(timeline.map(({ grade }) => grade?.letter)).toEqual([undefined, 'A', undefined, 'C']);
  expect(timeline[3]).toMatchObject({ season: 2025, inProgress: true });
});
