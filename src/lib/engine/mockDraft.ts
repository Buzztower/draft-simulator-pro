/**
 * The rules of a mock draft: whose turn it is, who owns which pick, and what is legal.
 * State is plain data and every change returns a new state, so the browser can run a draft
 * and the server can replay the same steps to check it.
 */
import type { Position } from '@/lib/draft/display';
import { DEFAULT_NEED, type TeamNeeds } from '@/lib/draft/needs';
import type { TeamCode } from '@/lib/draft/teams';

export type Chaos = 'realistic' | 'balanced' | 'wild';

export interface EngineProspect {
  id: string;
  rank: number;
  position: Position;
}

export interface Slot {
  overall: number;
  round: number;
  pickInRound: number;
  team: TeamCode;
}

export interface DraftConfig<P extends EngineProspect = EngineProspect> {
  seed: number;
  chaos: Chaos;
  userTeams: readonly TeamCode[];
  /** Every pick in the mock, in order from pick 1, with its owner before any trade. */
  slots: readonly Slot[];
  prospects: readonly P[];
  needs: Readonly<Partial<Record<TeamCode, TeamNeeds>>>;
}

/** A pick in this draft, or one in a later year named by the team it came from. */
export type DraftAsset =
  | { kind: 'current'; overall: number }
  | { kind: 'future'; yearsAway: number; round: number; originalTeam: TeamCode };

export interface TradeProposal {
  userTeam: TeamCode;
  cpuTeam: TeamCode;
  userSends: readonly DraftAsset[];
  cpuSends: readonly DraftAsset[];
}

export interface CompletedTrade extends TradeProposal {
  /** The pick that was on the clock when the trade was made. */
  atPick: number;
}

export interface MadePick extends Slot {
  prospectId: string;
}

export interface DraftState {
  slots: readonly Slot[];
  picks: readonly MadePick[];
  trades: readonly CompletedTrade[];
  /** Future picks that have changed hands, by assetKey. */
  futureOwners: Readonly<Record<string, TeamCode>>;
}

export const FUTURE_YEARS = [1, 2] as const;
export const FUTURE_ROUNDS = [1, 2, 3, 4] as const;
export const MAX_ASSETS_PER_SIDE = 6;

/** A step that breaks the rules of the draft. */
export class IllegalMove extends Error {}

export function createDraft(config: DraftConfig): DraftState {
  return { slots: config.slots, picks: [], trades: [], futureOwners: {} };
}

/** The pick on the clock, or undefined when the draft is over. */
export function currentSlot(state: DraftState): Slot | undefined {
  return state.slots[state.picks.length];
}

export function isUserTeam(config: DraftConfig, team: TeamCode): boolean {
  return config.userTeams.includes(team);
}

export function remainingSlots(state: DraftState): readonly Slot[] {
  return state.slots.slice(state.picks.length);
}

export function nextUserSlot(config: DraftConfig, state: DraftState): Slot | undefined {
  return remainingSlots(state).find((slot) => isUserTeam(config, slot.team));
}

export function availableProspects<P extends EngineProspect>(
  config: DraftConfig<P>,
  state: DraftState,
): P[] {
  const taken = new Set(state.picks.map((pick) => pick.prospectId));
  return config.prospects.filter((prospect) => !taken.has(prospect.id));
}

/** Positions a team has drafted so far, in order. */
export function draftedPositions(
  config: DraftConfig,
  state: DraftState,
  team: TeamCode,
): Position[] {
  const byId = new Map(config.prospects.map((prospect) => [prospect.id, prospect.position]));
  return state.picks.filter((pick) => pick.team === team).map((pick) => byId.get(pick.prospectId)!);
}

/** Positions where one player settles the need and a second barely matters. */
const ONE_IS_ENOUGH: ReadonlySet<Position> = new Set(['QB', 'RB', 'TE', 'K', 'P', 'LS']);

/** How badly a team wants a position, 0 to 5, after counting what it already drafted. */
export function needLevel(
  needs: TeamNeeds | undefined,
  position: Position,
  drafted: readonly Position[],
): number {
  const start = needs?.[position] ?? DEFAULT_NEED;
  const already = drafted.filter((p) => p === position).length;
  return Math.max(0, start - already * (ONE_IS_ENOUGH.has(position) ? 4 : 2));
}

export function makePick(config: DraftConfig, state: DraftState, prospectId: string): DraftState {
  const slot = currentSlot(state);
  if (!slot) throw new IllegalMove('The draft is over');
  if (!config.prospects.some((prospect) => prospect.id === prospectId)) {
    throw new IllegalMove(`Pick ${slot.overall}: that prospect is not on the board`);
  }
  if (state.picks.some((pick) => pick.prospectId === prospectId)) {
    throw new IllegalMove(`Pick ${slot.overall}: that prospect is already drafted`);
  }
  return { ...state, picks: [...state.picks, { ...slot, prospectId }] };
}

export function assetKey(asset: DraftAsset): string {
  return asset.kind === 'current'
    ? `pick-${asset.overall}`
    : `year${asset.yearsAway}-round${asset.round}-${asset.originalTeam}`;
}

/** Who owns an asset now. Undefined for a pick already made or one that does not exist. */
export function ownerOf(state: DraftState, asset: DraftAsset): TeamCode | undefined {
  if (asset.kind === 'current') {
    return remainingSlots(state).find((slot) => slot.overall === asset.overall)?.team;
  }
  return state.futureOwners[assetKey(asset)] ?? asset.originalTeam;
}

/** Everything a team can trade: picks left in this mock, then future picks, soonest first. */
export function teamAssets(state: DraftState, team: TeamCode): DraftAsset[] {
  const current = remainingSlots(state)
    .filter((slot) => slot.team === team)
    .map((slot): DraftAsset => ({ kind: 'current', overall: slot.overall }));
  const acquired = Object.entries(state.futureOwners)
    .filter(([, owner]) => owner === team)
    .map(([key]) => key.split('-')[2] as TeamCode);
  const origins = [team, ...new Set(acquired.filter((code) => code !== team))];
  const future = FUTURE_YEARS.flatMap((yearsAway) =>
    FUTURE_ROUNDS.flatMap((round) =>
      origins.map((originalTeam): DraftAsset => ({
        kind: 'future',
        yearsAway,
        round,
        originalTeam,
      })),
    ),
  );
  return [...current, ...future.filter((asset) => ownerOf(state, asset) === team)];
}

export interface TradeSide {
  from: TeamCode;
  to: TeamCode;
  assets: readonly DraftAsset[];
}

/** Moves the picks and nothing else. Throws unless each side owns all of what it sends. */
export function movePicks(state: DraftState, sides: readonly TradeSide[]): DraftState {
  const moves = new Map<string, TeamCode>();
  for (const { from, to, assets } of sides) {
    if (assets.length === 0 || assets.length > MAX_ASSETS_PER_SIDE) {
      throw new IllegalMove(`Each side sends 1 to ${MAX_ASSETS_PER_SIDE} picks`);
    }
    for (const asset of assets) {
      const key = assetKey(asset);
      if (moves.has(key)) throw new IllegalMove('A pick can only be in a trade once');
      if (ownerOf(state, asset) !== from) throw new IllegalMove(`${from} does not own that pick`);
      moves.set(key, to);
    }
  }
  const futureOwners = { ...state.futureOwners };
  for (const [key, to] of moves) if (!key.startsWith('pick-')) futureOwners[key] = to;
  return {
    ...state,
    slots: state.slots.map((s) => ({ ...s, team: moves.get(`pick-${s.overall}`) ?? s.team })),
    futureOwners,
  };
}

/** Only checks legality: whether the other team agrees is cpuTrade's job. */
export function applyTrade(
  config: DraftConfig,
  state: DraftState,
  proposal: TradeProposal,
): DraftState {
  const slot = currentSlot(state);
  if (!slot) throw new IllegalMove('The draft is over');
  const { userTeam, cpuTeam, userSends, cpuSends } = proposal;
  if (!isUserTeam(config, userTeam) || isUserTeam(config, cpuTeam)) {
    throw new IllegalMove('Trades are between one of your teams and a CPU team');
  }
  const next = movePicks(state, [
    { from: userTeam, to: cpuTeam, assets: userSends },
    { from: cpuTeam, to: userTeam, assets: cpuSends },
  ]);
  return {
    ...next,
    trades: [...state.trades, { userTeam, cpuTeam, userSends, cpuSends, atPick: slot.overall }],
  };
}
