/**
 * The rules of a draft room, on top of mockDraft. Here config.userTeams is every team a
 * person runs, whoever that person is, and the CPU runs the rest. A trade between two people
 * is stored like any other: userTeam is the side that made the offer.
 */
import { chooseCpuPick } from './cpuDraft';
import {
  createDraft,
  currentSlot,
  isUserTeam,
  makePick,
  movePicks,
  type CompletedTrade,
  type DraftConfig,
  type DraftState,
} from './mockDraft';

/** CPU teams in a live room take this long, so people can follow along and jump in. */
export const CPU_CLOCK_SEC = 2;

/**
 * Rebuilds a room from what is stored: trades in the order they were agreed, and picks from
 * the first on. Trades go in first because a pick can be undone after a trade: who owns what
 * never depends on how many picks have been made.
 */
export function roomState(
  config: DraftConfig,
  picks: readonly string[],
  trades: readonly CompletedTrade[],
): DraftState {
  let state = createDraft(config);
  for (const { userTeam, cpuTeam, userSends, cpuSends } of trades) {
    state = movePicks(state, [
      { from: userTeam, to: cpuTeam, assets: userSends },
      { from: cpuTeam, to: userTeam, assets: cpuSends },
    ]);
  }
  for (const prospectId of picks) state = makePick(config, state, prospectId);
  return { ...state, trades };
}

export interface AdvanceOptions {
  /** The player taken with the pick on the clock. Left out, the CPU chooses. */
  prospectId?: string;
  /** Also makes the CPU picks that follow, up to the next person's turn. */
  runCpu: boolean;
}

/** The draft after the pick on the clock is made. */
export function advanceRoom(
  config: DraftConfig,
  state: DraftState,
  { prospectId, runCpu }: AdvanceOptions,
): DraftState {
  let next = makePick(config, state, prospectId ?? chooseCpuPick(config, state));
  if (!runCpu) return next;
  for (let slot = currentSlot(next); slot && !isUserTeam(config, slot.team);) {
    next = makePick(config, next, chooseCpuPick(config, next));
    slot = currentSlot(next);
  }
  return next;
}

/** Seconds the pick on the clock gets. */
export function clockFor(config: DraftConfig, state: DraftState, timerSec: number): number {
  const slot = currentSlot(state);
  return slot && isUserTeam(config, slot.team) ? timerSec : CPU_CLOCK_SEC;
}

/**
 * Where undo goes back to: the last pick made for a person's team. CPU picks after it go too,
 * because undoing only those would bring the same ones straight back. Null when there is none.
 */
export function undoTarget(config: DraftConfig, state: DraftState): number | null {
  return state.picks.findLast((pick) => isUserTeam(config, pick.team))?.overall ?? null;
}
