/** Turns a finished room and the real picks into what the scoring engine needs. Pure. */
import { findPlayer } from '@/lib/draft/players';
import { ordinal, type Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';
import { DRAFT_STARTS_AT } from '@/lib/draft/year';
import {
  scoreRoom,
  type MockedPick,
  type PickOutcome,
  type RealPick,
  type RoomScore,
} from '@/lib/engine/roomScoring';
import { roomConfig, roomDraft } from './draft';
import type { RoomBoard, RoomPick, RoomSnapshot } from './types';

export interface RealPickRecord {
  overall: number;
  round: number;
  team: TeamCode;
  name: string;
  position: string;
  school: string | null;
  prospectId: string | null;
}

export interface NamedPick extends MockedPick {
  name: string;
  position: Position;
}

/** The parts of a room that decide its score. */
export type ScorableRoom<M> = Pick<RoomSnapshot, 'chaos' | 'trades'> & {
  picks: Pick<RoomPick, 'overall' | 'prospectId'>[];
  members: (M & { teams: TeamCode[] })[];
};
export type RoomResult<M> = RoomScore<M & { teams: TeamCode[] }, NamedPick>;

export const isLate = (madeAt: string) => Date.parse(madeAt) >= Date.parse(DRAFT_STARTS_AT);

export function scoreAgainstReality<M>(
  room: ScorableRoom<M>,
  board: RoomBoard,
  real: readonly RealPickRecord[],
  /** Overall numbers of room picks made once the real draft was under way. */
  late: ReadonlySet<number>,
): RoomResult<M> {
  const players = new Map(board.prospects.map((prospect) => [prospect.id, prospect]));
  const { picks } = roomDraft(roomConfig(board, room, []), {
    trades: room.trades,
    picks: room.picks.map((pick) => ({ ...pick, userId: null, auto: false })),
  });
  return scoreRoom(
    room.members
      .filter((member) => member.teams.length > 0)
      .map((entry) => ({
        entry,
        picks: picks
          .filter((pick) => entry.teams.includes(pick.team))
          .map((pick): NamedPick => {
            const { name, position } = players.get(pick.prospectId)!;
            return { ...pick, name, position, late: late.has(pick.overall) };
          }),
      })),
    real.map((pick): RealPick => ({
      overall: pick.overall,
      round: pick.round,
      team: pick.team,
      position: pick.position,
      // The board may have been imported again since the room drafted, which can change ids.
      prospectId:
        pick.prospectId && players.has(pick.prospectId)
          ? pick.prospectId
          : (findPlayer(board.prospects, pick)?.id ?? null),
    })),
  );
}

/** "Went 12th to BUF", or how long they have been waiting. */
export function whereabouts({ pick, went }: PickOutcome, through: number): string {
  if (pick.late) return 'Picked after the draft began';
  if (went) return `Went ${ordinal(went.overall)} to ${went.team}`;
  return through === 0 ? 'Not taken yet' : `Not taken in the first ${through}`;
}

/** Changes whenever the share card would, so nobody is shown yesterday's standings. */
export const cardVersion = <M>({ standings }: RoomResult<M>, entered: number): string =>
  [entered, ...standings.map(({ total }) => total)].join('.');
