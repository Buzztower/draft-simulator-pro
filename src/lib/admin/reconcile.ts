/** Checks the picks entered by hand against nflverse's list. Pure, so it is unit tested. */
import { samePick } from '@/lib/draft/players';
import type { Comparison, NflversePickRow, RealPickRow } from './types';

const agrees = (ours: RealPickRow, theirs: NflversePickRow) =>
  ours.team === theirs.team && ours.round === theirs.round && samePick(ours, theirs);

export function comparePicks(
  ours: readonly RealPickRow[],
  theirs: readonly NflversePickRow[],
): Omit<Comparison, 'syncedAt'> {
  const mine = new Map(ours.map((pick) => [pick.overall, pick]));
  const official = new Map(theirs.map((pick) => [pick.overall, pick]));
  const result: Omit<Comparison, 'syncedAt'> = { matching: [], confirmed: 0, differences: [] };
  for (const overall of [...new Set([...mine.keys(), ...official.keys()])].sort((a, b) => a - b)) {
    const a = mine.get(overall) ?? null;
    const b = official.get(overall) ?? null;
    if (!a || !b || !agrees(a, b)) result.differences.push({ overall, ours: a, theirs: b });
    else if (a.source === 'nflverse') result.confirmed += 1;
    else result.matching.push(overall);
  }
  return result;
}
