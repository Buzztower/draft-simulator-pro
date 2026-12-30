/** GM report cards as scripts/pipeline/compute_gm_grades.py writes them, and how pages list them. */
import type { Grade, Position, PositionGroup } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';

export type GmGroup = PositionGroup | Extract<Position, 'QB' | 'RB' | 'WR' | 'TE' | 'LB'>;

/** Any set of picks, graded. */
export interface Rollup {
  picks: number;
  /** Value added per pick, in points where 100 is the average player of a draft class. */
  perPick: number;
  /** How far luck alone usually moves perPick over this many picks. */
  luck: number;
  /** Share of picks that beat expectation, from 0 to 1. */
  hitRate: number;
  score: number;
  grade: Grade;
}

export interface GmTenure {
  team: TeamCode;
  /** First and last draft, not when they were hired or left. */
  first: number;
  /** Null while they still run the draft. */
  last: number | null;
  /** `shared`: someone else had final say. `coach_gm`: they were also the head coach. */
  control: 'primary' | 'shared' | 'coach_gm';
  /** Whether a source says who had final say, or we are going by the job title. */
  authority: 'stated' | 'title' | 'unclear';
  sourceUrl: string;
  announcementUrl: string | null;
  notes: string;
}

export interface GmClass extends Rollup {
  season: number;
  team: TeamCode;
  provisional: boolean;
  /** The grade after one, two and three seasons, where we have the snap counts for it. */
  years: Partial<Record<'1' | '2' | '3', Grade>>;
}

export interface GmPick {
  season: number;
  overall: number;
  team: TeamCode;
  name: string;
  group: GmGroup;
  actual: number;
  expected: number;
}

/** What the leaderboard needs. */
export interface GmSummary {
  slug: string;
  name: string;
  active: boolean;
  tenures: GmTenure[];
  /** The last season that is over. */
  lastComplete: number;
  /** Classes with three full seasons. Null when there are none yet. */
  settled: Rollup | null;
  all: Rollup;
}

export interface GmReport extends GmSummary {
  classes: GmClass[];
  rounds: { round: number; picks: number; actual: number; expected: number }[];
  positions: { group: GmGroup; picks: number; perPick: number }[];
  best: GmPick[];
  worst: GmPick[];
}

export const GM_SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const gmPath = ({ slug }: Pick<GmSummary, 'slug'>) => `/gm-grades/${slug}`;

export const SORTS = {
  grade: 'Grade',
  value: 'Value per pick',
  hits: 'Hit rate',
  picks: 'Picks',
  name: 'Name',
} as const;
export type GmSort = keyof typeof SORTS;

export const MIN_PICKS = [1, 20, 50, 100] as const;
const DEFAULT_MIN = 20;

export interface GmFilter {
  activeOnly: boolean;
  /** Count classes with fewer than three full seasons too. */
  recent: boolean;
  minPicks: (typeof MIN_PICKS)[number];
  sort: GmSort;
}

/** Reads the address bar. Anything unknown is ignored rather than refused. */
export function readGmFilter(query: URLSearchParams): GmFilter {
  const sort = query.get('sort') ?? '';
  return {
    activeOnly: query.get('active') === '1',
    recent: query.get('recent') === '1',
    minPicks: MIN_PICKS.find((n) => String(n) === query.get('min')) ?? DEFAULT_MIN,
    sort: Object.hasOwn(SORTS, sort) ? (sort as GmSort) : 'grade',
  };
}

export function gmHref(filter: GmFilter): string {
  const query = new URLSearchParams();
  if (filter.activeOnly) query.set('active', '1');
  if (filter.recent) query.set('recent', '1');
  if (filter.minPicks !== DEFAULT_MIN) query.set('min', String(filter.minPicks));
  if (filter.sort !== 'grade') query.set('sort', filter.sort);
  return query.size > 0 ? `/gm-grades?${query}` : '/gm-grades';
}

export interface GmRow {
  gm: GmSummary;
  record: Rollup;
  /** Shared by people with equal scores. Always by grade, whatever the sort. */
  place: number;
}

/** Best first. Names go from A to Z, by last name. */
export function rankGms(gms: readonly GmSummary[], filter: GmFilter): GmRow[] {
  const rows = gms
    .flatMap((gm) => {
      const record = filter.recent ? gm.all : gm.settled;
      return record && record.picks >= filter.minPicks && (gm.active || !filter.activeOnly)
        ? [{ gm, record }]
        : [];
    })
    .sort((a, b) => b.record.score - a.record.score || b.record.perPick - a.record.perPick);
  const ranked = rows.map((row) => ({
    ...row,
    place: 1 + rows.filter((other) => other.record.score > row.record.score).length,
  }));
  const last = ({ gm }: GmRow) => gm.name.split(' ').slice(1).join(' ') || gm.name;
  const order: Record<GmSort, (a: GmRow, b: GmRow) => number> = {
    grade: () => 0,
    value: (a, b) => b.record.perPick - a.record.perPick,
    hits: (a, b) => b.record.hitRate - a.record.hitRate,
    picks: (a, b) => b.record.picks - a.record.picks,
    name: (a, b) => last(a).localeCompare(last(b)),
  };
  return ranked.sort(order[filter.sort]);
}

/** People without a class that has had three full seasons, whom the default view leaves out. */
export const tooEarly = (gms: readonly GmSummary[]) => gms.filter((gm) => !gm.settled);

/** "2007 to 2017", "2024 on" or "2008". */
export function draftYears({ first, last }: Pick<GmTenure, 'first' | 'last'>): string {
  if (last === null) return `${first} on`;
  return first === last ? String(first) : `${first} to ${last}`;
}

/** The part of a tenure readers should know before crediting or blaming one person. */
export function controlNote({ control, authority }: GmTenure): string | null {
  if (authority === 'unclear') return 'Unclear who made the picks';
  if (control === 'shared') return 'Someone else had final say';
  return control === 'coach_gm' ? 'Also the head coach' : null;
}

export const percent = (share: number) => `${Math.round(share * 100)}%`;

/** 25.6 -> "+25.6", with a real minus sign and always one decimal. */
export function points(value: number): string {
  const text = Math.abs(value).toFixed(1);
  if (text === '0.0') return text;
  return `${value > 0 ? '+' : '\u2212'}${text}`;
}

/** Hits out of all picks. People who ran the same drafts are each counted. */
export function averageHitRate(rows: readonly { record: Rollup }[]): number {
  const picks = rows.reduce((sum, { record }) => sum + record.picks, 0);
  return picks && rows.reduce((sum, { record }) => sum + record.hitRate * record.picks, 0) / picks;
}
