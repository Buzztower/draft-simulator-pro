/** Filtering and formatting for the public big board. */
import { POSITIONS, type Position } from '@/lib/draft/display';
import type { SimProspect } from '@/lib/simulator/types';

export interface BoardFilter {
  position: Position | null;
  search: string;
}

/** Reads the address bar. Anything unknown is ignored rather than refused. */
export function readBoardFilter(query: URLSearchParams): BoardFilter {
  const position = query.get('pos')?.toUpperCase() as Position | undefined;
  return {
    position: position && POSITIONS.includes(position) ? position : null,
    search: (query.get('q') ?? '').trim().slice(0, 60),
  };
}

export function filterBoard(
  prospects: readonly SimProspect[],
  { position, search }: BoardFilter,
): SimProspect[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return prospects.filter(
    (p) =>
      (!position || p.position === position) &&
      words.every((word) => `${p.name} ${p.school} ${p.position}`.toLowerCase().includes(word)),
  );
}

/** The link for one position, keeping the search. */
export function boardHref(position: Position | null, search: string): string {
  const query = new URLSearchParams();
  if (position) query.set('pos', position);
  if (search) query.set('q', search);
  return query.size > 0 ? `/big-board?${query}` : '/big-board';
}

/** CollegeFootballData categories and stat names worth a column, by position. */
const KEY_STATS: Partial<Record<Position, [category: string, stat: string, label: string][]>> = {
  QB: [
    ['passing', 'YDS', 'pass yds'],
    ['passing', 'TD', 'TD'],
    ['passing', 'INT', 'INT'],
  ],
  RB: [
    ['rushing', 'YDS', 'rush yds'],
    ['rushing', 'TD', 'TD'],
  ],
  WR: [
    ['receiving', 'REC', 'rec'],
    ['receiving', 'YDS', 'yds'],
    ['receiving', 'TD', 'TD'],
  ],
  TE: [
    ['receiving', 'REC', 'rec'],
    ['receiving', 'YDS', 'yds'],
    ['receiving', 'TD', 'TD'],
  ],
};
const DEFENSE: [string, string, string][] = [
  ['defensive', 'TOT', 'tackles'],
  ['defensive', 'SACKS', 'sacks'],
  ['interceptions', 'INT', 'INT'],
];

/** The latest season in a few words, such as "812 yds, 9 TD in 2026". Empty without stats. */
export function statLine({ position, stats }: Pick<SimProspect, 'position' | 'stats'>): string {
  const [season, values] =
    Object.entries(stats ?? {}).sort(([a], [b]) => b.localeCompare(a))[0] ?? [];
  if (!values) return '';
  const parts = (KEY_STATS[position] ?? DEFENSE).flatMap(([category, stat, label]) => {
    const value = values[category]?.[stat];
    return value === undefined ? [] : [`${value} ${label}`];
  });
  return parts.length > 0 ? `${parts.join(', ')} in ${season}` : '';
}
