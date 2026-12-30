import type { TeamNeeds } from '@/lib/draft/needs';
import { needLevel } from '@/lib/engine/mockDraft';
import { NEED_POSITIONS, type NeedPosition } from '@/lib/draft/needs';
import type { Position } from '@/lib/draft/display';

/** 74.5 -> 6'2.5" */
export function formatHeight(inches: number | undefined): string {
  if (!inches) return '';
  return `${Math.floor(inches / 12)}'${Number((inches % 12).toFixed(2))}"`;
}

/** Needs after the picks made so far, most urgent first. */
export function liveNeeds(
  needs: TeamNeeds | undefined,
  drafted: readonly Position[],
): { position: NeedPosition; level: number }[] {
  return NEED_POSITIONS.map((position) => ({
    position,
    level: needLevel(needs, position, drafted),
  })).sort((a, b) => b.level - a.level);
}
