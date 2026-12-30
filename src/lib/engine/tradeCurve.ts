/**
 * Our trade value curve, fitted by scripts/pipeline/compute_trade_curve.py from what
 * drafted players went on to do. That script writes tradeCurveParams.json.
 */
import params from './tradeCurveParams.json';

export const CURVE_VERSION = params.version;
export const LAST_PICK = params.lastPick;
const TEAMS_PER_ROUND = 32;

/** Value of every pick. Index 0 is pick 1. */
export type PickValues = readonly number[];

const raw = (pick: number) => params.a * pick ** -params.b + params.c * Math.exp(-params.d * pick);

/** The fitted curve: pick 1 is worth 1000 points and pick 262 is worth 5. */
export const DEFAULT_PICK_VALUES: PickValues = Array.from({ length: LAST_PICK }, (_, index) => {
  const share = (raw(index + 1) - raw(LAST_PICK)) / (raw(1) - raw(LAST_PICK));
  const value = params.floorValue + (params.topValue - params.floorValue) * share;
  return Math.round(value * 100) / 100;
});

/** Value of a pick in this year's draft. Picks past the end of the curve get the last value. */
export function pickValue(overall: number, values: PickValues = DEFAULT_PICK_VALUES): number {
  if (!Number.isInteger(overall) || overall < 1) {
    throw new RangeError(`Not a pick number: ${overall}`);
  }
  return values[Math.min(overall, values.length) - 1]!;
}

/**
 * Value of a pick in a later draft. Its slot is unknown, so it counts as mid-round, and
 * each year of waiting costs one round: next year's 2nd equals a mid 3rd now.
 */
export function futurePickValue(
  round: number,
  yearsAway: number,
  values: PickValues = DEFAULT_PICK_VALUES,
): number {
  if (yearsAway < 0) throw new RangeError('A future pick cannot be in the past');
  const discounted = round + yearsAway;
  return pickValue((discounted - 1) * TEAMS_PER_ROUND + TEAMS_PER_ROUND / 2, values);
}

export type TradeAsset =
  { kind: 'current'; overall: number } | { kind: 'future'; round: number; yearsAway: number };

/** Total value of one side of a trade. */
export function packageValue(
  assets: readonly TradeAsset[],
  values: PickValues = DEFAULT_PICK_VALUES,
): number {
  const total = assets.reduce(
    (points, asset) =>
      points +
      (asset.kind === 'current'
        ? pickValue(asset.overall, values)
        : futurePickValue(asset.round, asset.yearsAway, values)),
    0,
  );
  return Math.round(total * 100) / 100;
}
