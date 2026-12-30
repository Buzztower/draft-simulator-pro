/**
 * How CPU teams trade. Values come from our own curve. That curve is flatter than the
 * charts people know, so on raw points a pile of late picks could buy the first overall
 * pick. Three house rules stop that: extra picks in a package count for less, top ten
 * picks cost more to pry loose, and someone has to send a real pick back.
 */
import type { TeamCode } from '@/lib/draft/teams';
import {
  assetKey,
  availableProspects,
  currentSlot,
  draftedPositions,
  isUserTeam,
  needLevel,
  nextUserSlot,
  remainingSlots,
  teamAssets,
  MAX_ASSETS_PER_SIDE,
  type Chaos,
  type DraftAsset,
  type DraftConfig,
  type DraftState,
  type TradeProposal,
} from './mockDraft';
import { createRngFor } from './rng';
import { futurePickValue, packageValue, pickValue } from './tradeCurve';

/** What the best, second best and later picks in a package count for to a CPU team. */
const PACKAGE_WEIGHTS = [1, 0.85, 0.7, 0.55, 0.4, 0.3] as const;
/** The best pick coming back must be worth this share of the best pick going out. */
const MIN_ANCHOR = 0.4;
/** Extra a team asks for the first overall pick. Fades to nothing at pick 11. */
const TOP_PICK_PREMIUM = 0.25;
const QB_URGENCY = 0.12;
const URGENCY = 0.07;
/** No CPU team ever sends more than this many times the raw value it receives. */
export const MAX_OVERPAY = 1 + QB_URGENCY;
/** The most an incoming offer asks you to overpay, on raw value. */
export const MAX_OFFER_ASK = 1.2;
/** How many picks later a team can be and still try to jump up. */
const JUMP_RANGE = 24;
const OFFER_CHANCE: Record<Chaos, { up: number; down: number }> = {
  realistic: { up: 0.35, down: 0.2 },
  balanced: { up: 0.5, down: 0.35 },
  wild: { up: 0.75, down: 0.55 },
};

export const assetValue = (asset: DraftAsset) =>
  asset.kind === 'current'
    ? pickValue(asset.overall)
    : futurePickValue(asset.round, asset.yearsAway);

/** What a CPU team feels it is receiving. */
function received(assets: readonly DraftAsset[]): number {
  return assets
    .map(assetValue)
    .sort((a, b) => b - a)
    .reduce((total, value, index) => total + value * PACKAGE_WEIGHTS[index]!, 0);
}

/** What a CPU team feels it is giving up. */
function givenUp(assets: readonly DraftAsset[]): number {
  return assets.reduce((total, asset) => {
    const early = asset.kind === 'current' ? Math.max(0, 11 - asset.overall) / 10 : 0;
    return total + assetValue(asset) * (1 + TOP_PICK_PREMIUM * early);
  }, 0);
}

/**
 * The extra a team will pay to pick at `overall`: 0 unless a player it badly needs is
 * still there and good value at that spot. Quarterbacks bring out the biggest overpay.
 */
export function urgency(
  config: DraftConfig,
  state: DraftState,
  team: TeamCode,
  overall: number,
): number {
  const drafted = draftedPositions(config, state, team);
  const targets = availableProspects(config, state).filter(
    (p) => p.rank <= overall * 1.15 + 2 && needLevel(config.needs[team], p.position, drafted) >= 4,
  );
  if (targets.some((p) => p.position === 'QB')) return QB_URGENCY;
  return targets.length > 0 ? URGENCY : 0;
}

export type TradeReaction = 'accepts' | 'close' | 'refuses';
export interface TradeVerdict {
  reaction: TradeReaction;
  /** Shown to the user when the answer is no. */
  reason: string | null;
}

const earliest = (assets: readonly DraftAsset[]) =>
  Math.min(...assets.map((asset) => (asset.kind === 'current' ? asset.overall : Infinity)));

/** Whether the CPU team takes a trade. The same trade in the same draft always gets the same answer. */
export function evaluateTrade(
  config: DraftConfig,
  state: DraftState,
  { cpuTeam, userSends, cpuSends }: TradeProposal,
): TradeVerdict {
  if (userSends.length === 0 || cpuSends.length === 0) {
    return { reaction: 'refuses', reason: 'Both teams have to send something.' };
  }
  if (Math.max(userSends.length, cpuSends.length) > MAX_ASSETS_PER_SIDE) {
    return {
      reaction: 'refuses',
      reason: `Each team can send ${MAX_ASSETS_PER_SIDE} picks at most.`,
    };
  }
  const target = earliest(userSends);
  const movingUp = target < earliest(cpuSends);
  const eager = movingUp ? urgency(config, state, cpuTeam, target) : 0;
  const best = (assets: readonly DraftAsset[]) => Math.max(...assets.map(assetValue));
  if (best(userSends) < best(cpuSends) * MIN_ANCHOR) {
    return { reaction: 'refuses', reason: `${cpuTeam} wants a better pick back.` };
  }
  const share = (received(userSends) * (1 + eager)) / givenUp(cpuSends);
  if (share >= 1) return { reaction: 'accepts', reason: null };
  return share >= 0.9
    ? { reaction: 'close', reason: `${cpuTeam} is close, but wants a little more.` }
    : { reaction: 'refuses', reason: `${cpuTeam} needs a lot more than that.` };
}

/** Singles, then pairs, cheapest first. Enough to balance any realistic trade. */
function* addOns(assets: readonly DraftAsset[]): Generator<DraftAsset[]> {
  const sorted = [...assets].sort((a, b) => assetValue(a) - assetValue(b));
  for (const asset of sorted) yield [asset];
  const pairs = sorted.flatMap((a, i) => sorted.slice(i + 1).map((b) => [a, b]));
  yield* pairs.sort((a, b) => packageValue(a) - packageValue(b));
}

/** The least you could add for the CPU team to say yes, or null when one or two picks cannot do it. */
export function counterOffer(
  config: DraftConfig,
  state: DraftState,
  proposal: TradeProposal,
): TradeProposal | null {
  const sending = new Set(proposal.userSends.map(assetKey));
  const spare = teamAssets(state, proposal.userTeam).filter((a) => !sending.has(assetKey(a)));
  for (const extra of addOns(spare)) {
    const counter = { ...proposal, userSends: [...proposal.userSends, ...extra] };
    if (evaluateTrade(config, state, counter).reaction === 'accepts') return counter;
  }
  return null;
}

/** A CPU team behind you wants your pick and pays at least full value for it. */
function offerToMoveUp(config: DraftConfig, state: DraftState): TradeProposal | null {
  const slot = currentSlot(state)!;
  const rng = createRngFor(config.seed, 'offer', slot.overall);
  if (rng() >= OFFER_CHANCE[config.chaos].up) return null;

  const seen = new Set<TeamCode>();
  const suitors = remainingSlots(state)
    .slice(1, JUMP_RANGE + 1)
    .filter(({ team }) => {
      if (seen.has(team) || isUserTeam(config, team)) return false;
      seen.add(team);
      return true;
    })
    .map((next) => ({
      next,
      eager: urgency(config, state, next.team, slot.overall) * (0.5 + rng()),
    }))
    .filter(({ eager }) => eager > 0)
    .sort((a, b) => b.eager - a.eager);

  const asking = pickValue(slot.overall);
  for (const { next } of suitors) {
    const theirPick: DraftAsset = { kind: 'current', overall: next.overall };
    const spare = teamAssets(state, next.team).filter(
      (asset) => assetKey(asset) !== assetKey(theirPick),
    );
    for (const extra of addOns(spare)) {
      const cpuSends = [theirPick, ...extra];
      if (packageValue(cpuSends) < asking) continue;
      const offer: TradeProposal = {
        userTeam: slot.team,
        cpuTeam: next.team,
        userSends: [{ kind: 'current', overall: slot.overall }],
        cpuSends,
      };
      if (evaluateTrade(config, state, offer).reaction === 'accepts') return offer;
    }
  }
  return null;
}

/** The CPU team on the clock would rather move back, so it shops its pick to you. */
function offerToMoveDown(config: DraftConfig, state: DraftState): TradeProposal | null {
  const slot = currentSlot(state)!;
  const next = nextUserSlot(config, state);
  if (!next) return null;
  // Settled once per pick of yours, so you get one of these at most before each turn.
  const rng = createRngFor(config.seed, 'offer', next.overall);
  rng();
  if (rng() >= OFFER_CHANCE[config.chaos].down) return null;
  if (next.overall - slot.overall !== 3 + Math.floor(rng() * 8)) return null;
  // Nobody moves back while the quarterback they need is sitting there.
  if (urgency(config, state, slot.team, slot.overall) === QB_URGENCY) return null;

  const offer: TradeProposal = {
    userTeam: next.team,
    cpuTeam: slot.team,
    userSends: [{ kind: 'current', overall: next.overall }],
    cpuSends: [{ kind: 'current', overall: slot.overall }],
  };
  const counter = counterOffer(config, state, offer);
  const fair = pickValue(slot.overall) * MAX_OFFER_ASK;
  return counter && packageValue(counter.userSends) <= fair ? counter : null;
}

/**
 * The trade a CPU team puts to you at the current pick, if any. It depends only on the seed
 * and the draft so far, and evaluateTrade always accepts it.
 */
export function incomingOffer(config: DraftConfig, state: DraftState): TradeProposal | null {
  const slot = currentSlot(state);
  if (!slot) return null;
  return isUserTeam(config, slot.team)
    ? offerToMoveUp(config, state)
    : offerToMoveDown(config, state);
}
