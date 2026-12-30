/** The instant grade at the end of a mock. 75 is a sound, unremarkable draft. */
import { positionUnit, type Grade, type Position } from '@/lib/draft/display';
import type { TeamNeeds } from '@/lib/draft/needs';
import { needLevel } from './mockDraft';
import { pickValue } from './tradeCurve';

export interface GradedPickInput {
  overall: number;
  round: number;
  rank: number;
  position: Position;
}

export interface GradeInput {
  /** One team's picks, in order. */
  picks: readonly GradedPickInput[];
  needs: TeamNeeds | undefined;
  /** Curve points of every pick this team sent and received in trades. */
  sent: number;
  got: number;
}

export interface GradeRow {
  label: string;
  score: number;
  weight: number;
}

export interface PickGrade {
  score: number;
  letter: Grade;
  note: string;
}

export interface MockGrade {
  score: number;
  letter: Grade;
  breakdown: GradeRow[];
  picks: PickGrade[];
}

const PAR = 75;
export const WEIGHTS = { board: 40, need: 30, position: 15, trades: 15 } as const;
const PICK_WEIGHT = WEIGHTS.board + WEIGHTS.need + WEIGHTS.position;
const NEED_SCORE = [30, 45, 60, 75, 90, 100] as const;
const PREMIUM: ReadonlySet<Position> = new Set(['QB', 'OT', 'EDGE', 'CB', 'WR']);

export const CUTOFFS: [number, Grade][] = [
  [95, 'A+'],
  [90, 'A'],
  [86, 'A-'],
  [82, 'B+'],
  [77, 'B'],
  [73, 'B-'],
  [69, 'C+'],
  [64, 'C'],
  [60, 'C-'],
  [56, 'D+'],
  [52, 'D'],
  [48, 'D-'],
];

export function letterFor(score: number): Grade {
  return CUTOFFS.find(([least]) => score >= least)?.[1] ?? 'F';
}

const clamp = (score: number) => Math.min(100, Math.max(0, score));
const round1 = (value: number) => Math.round(value * 10) / 10;

/** Compares ratios, not gaps: ten spots is a big reach at pick 5 and nothing at pick 200. */
export function boardScore(overall: number, rank: number): number {
  return clamp(PAR + 60 * Math.log((overall + 8) / (rank + 8)));
}

export function positionScore(position: Position, round: number, onBoard: boolean): number {
  if (positionUnit(position) === 'special') return round < 6 ? 30 : PAR;
  if (round > 2) return 80;
  if (PREMIUM.has(position)) return 100;
  return onBoard ? 80 : 60;
}

/** Gaining a tenth of what you sent is worth 25 points. No trades is par. */
export function tradeScore(sent: number, got: number): number {
  return sent > 0 ? clamp(PAR + 250 * ((got - sent) / sent)) : PAR;
}

function describe(board: number, need: number, gap: number): string {
  const spots = `${Math.abs(gap)} ${Math.abs(gap) === 1 ? 'spot' : 'spots'}`;
  const value =
    board >= 80
      ? `Fell ${spots} past board rank`
      : board <= 65
        ? `Taken ${spots} ahead of board rank`
        : 'Right around board rank';
  const fit =
    need >= 4 ? 'at a top need' : need >= 2 ? 'at a useful spot' : 'at a spot you had covered';
  return `${value}, ${fit}.`;
}

/** Null when the team made no picks, because there is nothing to grade. */
export function gradeMock({ picks, needs, sent, got }: GradeInput): MockGrade | null {
  if (picks.length === 0) return null;
  const parts = picks.map((pick, index) => {
    const before = picks.slice(0, index).map((earlier) => earlier.position);
    const need = needLevel(needs, pick.position, before);
    const board = boardScore(pick.overall, pick.rank);
    return {
      weight: pickValue(pick.overall),
      board,
      need: NEED_SCORE[Math.min(5, Math.round(need))]!,
      position: positionScore(pick.position, pick.round, board >= PAR - 5),
      note: describe(board, need, pick.overall - pick.rank),
    };
  });
  // Early picks matter more, in proportion to what the pick is worth.
  const total = parts.reduce((sum, part) => sum + part.weight, 0);
  const average = (key: 'board' | 'need' | 'position') =>
    parts.reduce((sum, part) => sum + part[key] * part.weight, 0) / total;

  const breakdown: GradeRow[] = [
    { label: 'Board value', score: round1(average('board')), weight: WEIGHTS.board },
    { label: 'Team need', score: round1(average('need')), weight: WEIGHTS.need },
    { label: 'Positional value', score: round1(average('position')), weight: WEIGHTS.position },
    { label: 'Trades', score: round1(tradeScore(sent, got)), weight: WEIGHTS.trades },
  ];
  const score = round1(breakdown.reduce((sum, row) => sum + row.score * row.weight, 0) / 100);
  return {
    score,
    letter: letterFor(score),
    breakdown,
    picks: parts.map((part) => {
      const mixed =
        part.board * WEIGHTS.board + part.need * WEIGHTS.need + part.position * WEIGHTS.position;
      const pickScore = round1(mixed / PICK_WEIGHT);
      return { score: pickScore, letter: letterFor(pickScore), note: part.note };
    }),
  };
}

/** One grade for a user running several teams, weighted by the picks each team made. */
export function combineGrades(
  teams: readonly { grade: MockGrade; picks: readonly GradedPickInput[] }[],
): Omit<MockGrade, 'picks'> | null {
  if (teams.length === 0) return null;
  const weights = teams.map(({ picks }) => picks.reduce((sum, p) => sum + pickValue(p.overall), 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const mean = (of: (grade: MockGrade) => number) =>
    round1(teams.reduce((sum, { grade }, i) => sum + of(grade) * weights[i]!, 0) / total);
  const score = mean((grade) => grade.score);
  return {
    score,
    letter: letterFor(score),
    breakdown: teams[0]!.grade.breakdown.map((row, index) => ({
      ...row,
      score: mean((grade) => grade.breakdown[index]!.score),
    })),
  };
}
