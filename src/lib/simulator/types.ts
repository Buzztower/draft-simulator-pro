import type { NeedPosition, TeamNeeds } from '@/lib/draft/needs';
import type { TeamCode } from '@/lib/draft/teams';
import type { Chaos, EngineProspect, Slot } from '@/lib/engine/mockDraft';

export interface SimProspect extends EngineProspect {
  name: string;
  school: string;
  /** Rank among players at the same position. */
  positionRank: number;
  heightIn?: number;
  weightLb?: number;
  forty?: number;
  /** Combine results by nflverse name, plus our athleticism_score out of 10. */
  combine?: Record<string, number>;
  /** Season, then category, then stat. */
  stats?: Record<string, Record<string, Record<string, number>>>;
  blurb?: string;
  placeholder?: true;
}

export interface SimTeam {
  code: TeamCode;
  capSpaceM: number | null;
  needs: TeamNeeds;
}

export interface SimulatorData {
  /** Bundled is the starter data in baseline.json, used until a database is connected. */
  source: 'database' | 'bundled';
  teams: SimTeam[];
  slots: Slot[];
  prospects: SimProspect[];
}

export const SPEEDS = ['slow', 'normal', 'fast', 'instant'] as const;
export type Speed = (typeof SPEEDS)[number];
export const CHAOS_LEVELS = ['realistic', 'balanced', 'wild'] as const satisfies readonly Chaos[];

/** Everything chosen before a draft. Lives in the draft room URL, so a mock can be rerun. */
export interface MockSettings {
  teams: TeamCode[];
  rounds: number;
  chaos: Chaos;
  speed: Speed;
  seed: number;
  /** Only the values that differ from the team's defaults. */
  needs: Partial<Record<TeamCode, Partial<Record<NeedPosition, number>>>>;
  cap: Partial<Record<TeamCode, number>>;
}
