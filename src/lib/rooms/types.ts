import type { TeamCode } from '@/lib/draft/teams';
import type { Chaos, DraftAsset, Slot } from '@/lib/engine/mockDraft';
import type { SimProspect, SimTeam } from '@/lib/simulator/types';

export const ROOM_CODE = /^[A-Z0-9]{6}$/;

export const ROOM_MODES = ['live', 'slow'] as const;
export type RoomMode = (typeof ROOM_MODES)[number];

const HOUR = 3600;
/** Seconds per pick. */
export const ROOM_TIMERS = {
  live: [30, 60, 120, 300],
  slow: [4 * HOUR, 8 * HOUR, 12 * HOUR, 24 * HOUR],
} as const satisfies Record<RoomMode, readonly number[]>;

/** "30 sec", "5 min", "8 hours" */
export function timerLabel(seconds: number): string {
  if (seconds >= HOUR) return `${seconds / HOUR} hours`;
  return seconds >= 60 ? `${seconds / 60} min` : `${seconds} sec`;
}

export const MAX_NAME = 24;
export const MAX_ROOM_NAME = 40;
export const MAX_MESSAGE = 300;

export interface RoomMember {
  userId: string;
  name: string;
  teams: TeamCode[];
}

export interface RoomPick {
  overall: number;
  prospectId: string;
  /** Null when the CPU made it. */
  userId: string | null;
  auto: boolean;
}

export interface RoomTrade {
  id: number;
  fromTeam: TeamCode;
  toTeam: TeamCode;
  /** What fromTeam sends. */
  offered: DraftAsset[];
  requested: DraftAsset[];
  status: 'pending' | 'accepted';
  atPick: number | null;
}

export interface RoomMessage {
  id: number;
  kind: 'chat' | 'event';
  userId: string | null;
  author: string | null;
  body: string;
  at: string;
}

/** Everything about a room that changes. Built by private.room_snapshot in the database. */
export interface RoomSnapshot {
  id: string;
  code: string;
  name: string;
  hostId: string | null;
  draftYear: number;
  rounds: number;
  mode: RoomMode;
  timerSec: number;
  chaos: Chaos;
  status: 'lobby' | 'active' | 'paused' | 'completed';
  /** Goes up with every change to the draft. */
  version: number;
  currentPick: number;
  deadlineAt: string | null;
  /** Only while paused. */
  clockLeftSec: number | null;
  /** The database's time when this was read, to correct for a browser clock that is off. */
  now: string;
  members: RoomMember[];
  picks: RoomPick[];
  trades: RoomTrade[];
  messages: RoomMessage[];
}

/** The order, players and needs as they were when the draft started. */
export interface RoomBoard {
  slots: Slot[];
  prospects: SimProspect[];
  teams: SimTeam[];
}

export interface RoomInvite {
  name: string;
  host: string | null;
  rounds: number;
  mode: RoomMode;
  timerSec: number;
  status: RoomSnapshot['status'];
  members: number;
}
