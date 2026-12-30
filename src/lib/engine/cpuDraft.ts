/**
 * How a CPU team picks. Every available prospect gets a score: what his board rank is worth
 * on our trade curve, times need, times position, times a little luck. Highest score wins.
 */
import { positionUnit, type Position } from '@/lib/draft/display';
import {
  availableProspects,
  currentSlot,
  draftedPositions,
  IllegalMove,
  needLevel,
  type Chaos,
  type DraftConfig,
  type DraftState,
  type EngineProspect,
} from './mockDraft';
import { createRngFor, type Rng } from './rng';
import { pickValue } from './tradeCurve';

/** Index is the need level, 0 to 5. */
const NEED_WEIGHT = [0.55, 0.8, 0.9, 1, 1.08, 1.15] as const;

/** Rounds 1 and 2 only. Positions not listed are neutral. */
const EARLY_POSITION_WEIGHT: Partial<Record<Position, number>> = {
  QB: 1.1,
  OT: 1.05,
  EDGE: 1.05,
  WR: 1.04,
  CB: 1.03,
  IOL: 0.95,
  S: 0.95,
  TE: 0.95,
  LB: 0.94,
  RB: 0.93,
};
const EARLY_ROUNDS = 2;
const FIRST_SPECIALIST_ROUND = 5;

interface ChaosProfile {
  /** Spread of the luck term. */
  spread: number;
  /** The furthest down the board a team will reach: pick * stretch + slack. */
  stretch: number;
  slack: number;
}
const CHAOS: Record<Chaos, ChaosProfile> = {
  realistic: { spread: 0.04, stretch: 1.25, slack: 6 },
  balanced: { spread: 0.08, stretch: 1.5, slack: 10 },
  wild: { spread: 0.18, stretch: 2, slack: 25 },
};

/** The most players a team takes at one position, by the round it is picking in. */
export function positionLimit(position: Position, round: number): number {
  if (positionUnit(position) === 'special') return round < FIRST_SPECIALIST_ROUND ? 0 : 1;
  if (position === 'QB') return round <= 5 ? 1 : 2;
  return round <= 3 ? 2 : 3;
}

/** What a prospect is worth to a team before any luck. */
export function fitScore(prospect: EngineProspect, need: number, round: number): number {
  const needWeight = NEED_WEIGHT[Math.min(5, Math.max(0, Math.round(need)))]!;
  const early = round <= EARLY_ROUNDS ? (EARLY_POSITION_WEIGHT[prospect.position] ?? 1) : 1;
  // A club with its quarterback does not spend an early pick on another.
  const settled = prospect.position === 'QB' && need <= 2 ? 0.6 : 1;
  return pickValue(prospect.rank) * needWeight * early * settled;
}

/** Roughly normal, centred on 0, never beyond 3 spreads. */
const bell = (rng: Rng) => (rng() + rng() + rng() + rng() + rng() + rng() - 3) * Math.SQRT2;

export function chooseCpuPick(config: DraftConfig, state: DraftState): string {
  const slot = currentSlot(state);
  const available = availableProspects(config, state).sort((a, b) => a.rank - b.rank);
  const best = available[0];
  if (!slot || !best) throw new IllegalMove('There is nobody left to pick');

  const { spread, stretch, slack } = CHAOS[config.chaos];
  const drafted = draftedPositions(config, state, slot.team);
  const count = (position: Position) => drafted.filter((p) => p === position).length;
  const furthest = Math.max(slot.overall * stretch, best.rank) + slack;
  const rng = createRngFor(config.seed, 'pick', slot.overall);

  let choice = best;
  let top = -Infinity;
  for (const prospect of available) {
    if (prospect.rank > furthest) break;
    // Drawn for everyone, so one player's eligibility never changes another's luck.
    const luck = Math.exp(spread * bell(rng));
    if (count(prospect.position) >= positionLimit(prospect.position, slot.round)) continue;
    const need = needLevel(config.needs[slot.team], prospect.position, drafted);
    const score = fitScore(prospect, need, slot.round) * luck;
    if (score > top) [choice, top] = [prospect, score];
  }
  return choice.id;
}
