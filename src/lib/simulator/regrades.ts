/** What a saved mock looks like as its players' NFL seasons come in. */
import type { Grade, Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';

export interface RegradePick {
  overall: number;
  name: string;
  position: Position;
  /** The mock team that took them. */
  team: TeamCode;
  /** Null when nobody drafted them. */
  realPick: number | null;
  realTeam: TeamCode | null;
  /** Both in points where 100 is the average player of that draft class. */
  actual: number;
  expected: number;
}

/** One row of mock_regrades, written by scripts/pipeline/regrade_saved_mocks.py. */
export interface Regrade {
  season: number;
  score: number;
  letter: Grade;
  breakdown: {
    year: 1 | 2 | 3;
    /** The season was still being played when this was worked out. */
    inProgress: boolean;
    /** Against the draft-day score. */
    delta: number | null;
    /** Overall picks in the mock. Null when nobody beat, or fell short of, expectation. */
    steal: number | null;
    bust: number | null;
    picks: RegradePick[];
  };
}

export interface GradeColumn {
  label: string;
  /** Null until that season is in. */
  grade: { letter: Grade; score: number } | null;
  /** The season it covers. Null on draft day. */
  season: number | null;
  inProgress: boolean;
}

/** Draft day and the three seasons after it, whether they have happened yet or not. */
export function gradeTimeline(
  draftYear: number,
  draftDay: GradeColumn['grade'],
  regrades: readonly (Pick<Regrade, 'season' | 'letter' | 'score'> & { inProgress?: boolean })[],
): GradeColumn[] {
  return [
    { label: 'Draft day', grade: draftDay, season: null, inProgress: false },
    ...[1, 2, 3].map((year) => {
      const season = draftYear + year - 1;
      const row = regrades.find((regrade) => regrade.season === season);
      return {
        label: `Year ${year}`,
        grade: row ? { letter: row.letter, score: Number(row.score) } : null,
        season,
        inProgress: row?.inProgress ?? false,
      };
    }),
  ];
}
