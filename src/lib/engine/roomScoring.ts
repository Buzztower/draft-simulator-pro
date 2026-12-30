/**
 * Scores a finished room against the real draft. Each pick earns the best rule it meets, never
 * the sum of several, and the score only looks at what has been entered so far, so the same
 * code runs live on draft night and after it.
 */
import type { Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';
import { pickValue } from './tradeCurve';

export const RULES = {
  slot: { points: 25, label: 'Exact player, team and pick' },
  team: { points: 18, label: 'Exact player and team, at another pick' },
  near: { points: 12, label: 'Exact player within 5 picks, any team' },
  round: { points: 8, label: 'Exact player in the right round' },
  position: { points: 5, label: 'Right position for the team at that pick' },
} as const;
export type Rule = keyof typeof RULES;

const NEAR = 5;
/** A right position is worth points, but only naming the player counts as a call. */
const BEST_CALL_MIN = RULES.round.points;

export interface RealPick {
  overall: number;
  round: number;
  team: TeamCode;
  position: string;
  /** The same player's id on the room's board. Null for someone who was not on it. */
  prospectId: string | null;
}

export interface MockedPick {
  overall: number;
  round: number;
  team: TeamCode;
  prospectId: string;
  position: Position;
  /** Made after the real draft began, so it cannot score. */
  late?: boolean;
}

export interface PickOutcome<P extends MockedPick = MockedPick> {
  pick: P;
  points: number;
  rule: Rule | null;
  /** Where the player really went. Null while nobody has taken them. */
  went: RealPick | null;
}

export interface EntryScore<E, P extends MockedPick = MockedPick> {
  entry: E;
  /** People with the same total share a place. */
  place: number;
  total: number;
  outcomes: PickOutcome<P>[];
  bestCall: PickOutcome<P> | null;
  whiff: PickOutcome<P> | null;
}

export interface RoomScore<E, P extends MockedPick = MockedPick> {
  standings: EntryScore<E, P>[];
  /** The best single call in the room, and who made it. */
  crystalBall: { by: E; outcome: PickOutcome<P> } | null;
  biggestWhiff: { by: E; outcome: PickOutcome<P> } | null;
  /** Every pick from 1 to here is in. */
  through: number;
}

/** The last pick with nothing missing before it, so a gap never makes a player look passed over. */
export function picksThrough(real: readonly RealPick[]): number {
  const entered = new Set(real.map((pick) => pick.overall));
  let through = 0;
  while (entered.has(through + 1)) through += 1;
  return through;
}

function ruleFor(pick: MockedPick, went: RealPick | null, atSlot?: RealPick): Rule | null {
  if (went) {
    if (went.team === pick.team) return went.overall === pick.overall ? 'slot' : 'team';
    if (Math.abs(went.overall - pick.overall) <= NEAR) return 'near';
    if (went.round === pick.round) return 'round';
  }
  return atSlot?.team === pick.team && atSlot.position === pick.position ? 'position' : null;
}

/** How much draft value a player fell past the pick spent on them. Zero unless it was a miss. */
function missSize({ pick, points, went }: PickOutcome, through: number): number {
  const landed = went?.overall ?? through + 1;
  if (points > 0 || pick.late || landed <= pick.overall + NEAR) return 0;
  return pickValue(pick.overall) - pickValue(landed);
}

/** The largest by a measure, or null when nothing measures above zero. The first wins a tie. */
function top<T>(items: readonly T[], measure: (item: T) => number): T | null {
  let best: T | null = null;
  let most = 0;
  for (const item of items) {
    const size = measure(item);
    if (size > most) [best, most] = [item, size];
  }
  return best;
}

/** More points first. Between equals, the later pick was the harder call. */
const callSize = ({ points, pick }: PickOutcome) =>
  points >= BEST_CALL_MIN ? points + pick.overall / 1000 : 0;

export function scoreRoom<E, P extends MockedPick>(
  entries: readonly { entry: E; picks: readonly P[] }[],
  real: readonly RealPick[],
): RoomScore<E, P> {
  const bySlot = new Map(real.map((pick) => [pick.overall, pick]));
  const byPlayer = new Map(
    real.flatMap((pick) => (pick.prospectId ? [[pick.prospectId, pick] as const] : [])),
  );
  const through = picksThrough(real);

  const scored = entries.map(({ entry, picks }) => {
    const outcomes = picks.map((pick): PickOutcome<P> => {
      const went = byPlayer.get(pick.prospectId) ?? null;
      const rule = pick.late ? null : ruleFor(pick, went, bySlot.get(pick.overall));
      return { pick, went, rule, points: rule ? RULES[rule].points : 0 };
    });
    return {
      entry,
      outcomes,
      total: outcomes.reduce((sum, { points }) => sum + points, 0),
      bestCall: top(outcomes, callSize),
      whiff: top(outcomes, (outcome) => missSize(outcome, through)),
    };
  });

  const calls = scored.flatMap(({ entry, bestCall }) =>
    bestCall ? [{ by: entry, outcome: bestCall }] : [],
  );
  const whiffs = scored.flatMap(({ entry, whiff }) =>
    whiff ? [{ by: entry, outcome: whiff }] : [],
  );
  return {
    standings: scored
      .map((score) => ({
        ...score,
        place: 1 + scored.filter((other) => other.total > score.total).length,
      }))
      .sort((a, b) => a.place - b.place),
    crystalBall: top(calls, ({ outcome }) => callSize(outcome)),
    biggestWhiff: top(whiffs, ({ outcome }) => missSize(outcome, through)),
    through,
  };
}
