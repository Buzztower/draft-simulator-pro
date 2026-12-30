import type { Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';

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

export interface TradedPickRow {
  id: number;
  round: number;
  originalTeam: TeamCode;
  toTeam: TeamCode;
  note: string | null;
  announcedDate: string | null;
  /** False for picks the seed script imported and no admin has saved yet. */
  checked: boolean;
}

export interface ExtraPickRow {
  id: number;
  round: number;
  positionInRound: number;
  originalTeam: TeamCode;
  toTeam: TeamCode | null;
  kind: 'compensatory' | 'resolution';
  note: string | null;
}

export interface OrderSlotRow {
  round: number;
  overallPick: number;
  originalTeam: TeamCode;
  currentTeam: TeamCode;
  isCompensatory: boolean;
  isProjected: boolean;
  sourceNote: string | null;
}

export interface DraftOrderData {
  slots: OrderSlotRow[];
  trades: TradedPickRow[];
  extras: ExtraPickRow[];
}

export interface TeamBaselineRow {
  code: TeamCode;
  capSpaceM: number | null;
  needs: Partial<Record<NeedPosition, number>>;
}

export interface ProspectRow {
  id: string;
  rank: number | null;
  positionalRank: number | null;
  fullName: string;
  position: Position;
  school: string;
  blurb: string | null;
  isActive: boolean;
  isPlaceholder: boolean;
}
