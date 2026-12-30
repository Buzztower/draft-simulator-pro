/** Turns a stored room into engine terms. Shared by the server and the room screen. */
import type { TeamCode } from '@/lib/draft/teams';
import type { DraftConfig, DraftState } from '@/lib/engine/mockDraft';
import { roomState } from '@/lib/engine/roomDraft';
import type { SimProspect } from '@/lib/simulator/types';
import type { RoomBoard, RoomMember, RoomSnapshot } from './types';

/** Who runs each team. Teams that are missing belong to the CPU. */
export function teamOwners(members: readonly RoomMember[]): Map<TeamCode, RoomMember> {
  return new Map(members.flatMap((member) => member.teams.map((team) => [team, member] as const)));
}

export function roomConfig(
  board: RoomBoard,
  room: Pick<RoomSnapshot, 'chaos'>,
  userTeams: readonly TeamCode[],
  /** Only the server knows it, so nobody can work out the CPU picks ahead of time. */
  seed = 0,
): DraftConfig<SimProspect> {
  return {
    seed,
    chaos: room.chaos,
    userTeams,
    slots: board.slots,
    prospects: board.prospects,
    needs: Object.fromEntries(board.teams.map((team) => [team.code, team.needs])),
  };
}

export function roomDraft(
  config: DraftConfig,
  room: Pick<RoomSnapshot, 'picks' | 'trades'>,
): DraftState {
  return roomState(
    config,
    room.picks.map((pick) => pick.prospectId),
    room.trades
      .filter((trade) => trade.status === 'accepted')
      .map((trade) => ({
        userTeam: trade.fromTeam,
        cpuTeam: trade.toTeam,
        userSends: trade.offered,
        cpuSends: trade.requested,
        atPick: trade.atPick!,
      })),
  );
}

/** Seconds left on the clock. Paused rooms stand still. */
export function secondsLeft(
  room: Pick<RoomSnapshot, 'deadlineAt' | 'clockLeftSec'>,
  serverNow: number,
): number {
  if (!room.deadlineAt) return room.clockLeftSec ?? 0;
  return Math.max(0, (Date.parse(room.deadlineAt) - serverNow) / 1000);
}
