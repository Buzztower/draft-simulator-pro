/** Formatting and tone rules shared by the draft components. Pure, so they are unit tested. */

export type Tone = 'emerald' | 'cyan' | 'amber' | 'red' | 'neutral';

export type Unit = 'offense' | 'defense' | 'special';

const UNITS = {
  offense: ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL'],
  defense: ['EDGE', 'DT', 'LB', 'CB', 'S'],
  special: ['K', 'P', 'LS'],
} as const satisfies Record<Unit, readonly string[]>;

export const POSITIONS = [...UNITS.offense, ...UNITS.defense, ...UNITS.special];
export type Position = (typeof POSITIONS)[number];

/** The broader groups past drafts are compared by. */
const GROUP_UNITS = { OL: 'offense', DL: 'defense', DB: 'defense', ST: 'special' } as const;
export type PositionGroup = keyof typeof GROUP_UNITS;

export function positionUnit(position: Position | PositionGroup): Unit {
  if (position in GROUP_UNITS) return GROUP_UNITS[position as PositionGroup];
  if ((UNITS.offense as readonly string[]).includes(position)) return 'offense';
  return (UNITS.defense as readonly string[]).includes(position) ? 'defense' : 'special';
}

export const GRADES = [
  'A+',
  'A',
  'A-',
  'B+',
  'B',
  'B-',
  'C+',
  'C',
  'C-',
  'D+',
  'D',
  'D-',
  'F',
] as const;
export type Grade = (typeof GRADES)[number];

export function gradeTone(grade: Grade): Tone {
  if (grade.startsWith('A')) return 'emerald';
  if (grade.startsWith('B')) return 'cyan';
  if (grade.startsWith('C')) return 'amber';
  return 'red';
}

/** 84 -> "1:24", 5400 -> "1:30:00". Never goes below zero. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  const rest = pad(total % 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${rest}` : `${minutes}:${rest}`;
}

export function clockTone(seconds: number): 'emerald' | 'amber' | 'red' {
  if (seconds < 10) return 'red';
  return seconds < 20 ? 'amber' : 'emerald';
}

/** Round and slot, for example "2.06". */
export function formatSlot(round: number, slot: number): string {
  return `${round}.${String(slot).padStart(2, '0')}`;
}

/** Picks later than board rank are value, earlier are a reach. Within two spots counts as even. */
export function valueDelta(
  overall: number,
  boardRank: number,
): {
  label: string;
  tone: Tone;
} {
  const delta = overall - boardRank;
  if (delta > 2) return { label: `+${delta} Value`, tone: 'emerald' };
  if (delta < -2) return { label: `\u2212${-delta} Reach`, tone: 'red' };
  return { label: 'On board', tone: 'neutral' };
}

export interface TradeBalance {
  /** Net points to you as a share of the larger side, from -100 to 100. */
  percent: number;
  net: number;
  verdict: 'empty' | 'even' | 'gain' | 'loss';
}

/** How far apart two sides can be, in percent, and still count as even. */
export const EVEN_TRADE_PERCENT = 5;

export function tradeBalance(youSend: number, youGet: number): TradeBalance {
  const larger = Math.max(youSend, youGet);
  if (larger <= 0) return { percent: 0, net: 0, verdict: 'empty' };
  const net = youGet - youSend;
  const percent = Math.round((net / larger) * 100);
  if (Math.abs(percent) <= EVEN_TRADE_PERCENT) return { percent, net, verdict: 'even' };
  return { percent, net, verdict: net > 0 ? 'gain' : 'loss' };
}

/** 1 -> "1st", 12 -> "12th", 23 -> "23rd" */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${(!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
}
