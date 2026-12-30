import type { DraftState } from '@/lib/engine/mockDraft';
import { buildReport, type MockReport } from '@/lib/simulator/report';
import { roomConfig, roomDraft } from './draft';
import type { RoomBoard, RoomMember, RoomSnapshot } from './types';

export interface Standing {
  /** People with the same score share a place. Null when there was nothing to grade. */
  place: number | null;
  member: RoomMember;
  report: MockReport;
}

/** Everyone who ran a team, best grade first. */
export function roomStandings(room: RoomSnapshot, board: RoomBoard): Standing[] {
  const state: DraftState = roomDraft(roomConfig(board, room, []), room);
  const graded = room.members
    .filter((member) => member.teams.length > 0)
    .map((member) => ({
      member,
      report: buildReport(roomConfig(board, room, member.teams), state, room.rounds),
    }))
    .sort((a, b) => (b.report.overall?.score ?? -1) - (a.report.overall?.score ?? -1));
  return graded.map((entry) => {
    const score = entry.report.overall?.score;
    const place =
      score === undefined
        ? null
        : 1 + graded.filter(({ report }) => (report.overall?.score ?? -1) > score).length;
    return { place, ...entry };
  });
}
