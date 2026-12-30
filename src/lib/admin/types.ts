import type { Position } from '@/lib/draft/display';
import { NEED_POSITIONS, type NeedPosition } from '@/lib/draft/needs';
import type { TeamCode } from '@/lib/draft/teams';

export { NEED_POSITIONS, type NeedPosition };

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

/** A pick in the real draft. */
export interface RealPickRow {
  overall: number;
  round: number;
  team: TeamCode;
  name: string;
  /** Ours for a player on the board. Otherwise as entered, or as nflverse has it. */
  position: string;
  school: string | null;
  prospectId: string | null;
  source: 'manual' | 'nflverse';
}

export type NflversePickRow = Omit<RealPickRow, 'prospectId' | 'source'>;

export interface BoardPlayer {
  id: string;
  name: string;
  position: Position;
  school: string;
  rank: number | null;
}

export interface DraftNightData {
  picks: RealPickRow[];
  slots: { overall: number; round: number; team: TeamCode }[];
  board: BoardPlayer[];
  /** False until compensatory picks are in, so later pick numbers cannot be trusted. */
  orderIsFinal: boolean;
}

export interface Comparison {
  /** When the pipeline last copied nflverse. Null when it has no picks for this draft. */
  syncedAt: string | null;
  /** Picks where both agree but nflverse has not been confirmed as the source yet. */
  matching: number[];
  confirmed: number;
  differences: {
    overall: number;
    ours: RealPickRow | null;
    theirs: NflversePickRow | null;
  }[];
}
