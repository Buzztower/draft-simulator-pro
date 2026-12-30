import type { Position } from './display';

/** Positions a team can need. Specialists are left out. */
export const NEED_POSITIONS = [
  'QB',
  'RB',
  'WR',
  'TE',
  'OT',
  'IOL',
  'EDGE',
  'DT',
  'LB',
  'CB',
  'S',
] as const satisfies readonly Position[];
export type NeedPosition = (typeof NEED_POSITIONS)[number];

/** Priority per position: 1 is set, 5 is urgent. A missing position counts as average. */
export type TeamNeeds = Partial<Record<Position, number>>;
export const DEFAULT_NEED = 3;
export const NEED_LABELS = ['Set', 'Low', 'Medium', 'High', 'Urgent'] as const;
