/**
 * What people can do in a room. Each step reads the room, works out the result with the
 * engine, and commits it against the version it read. When someone else got in first the
 * commit is refused, and the step is worked out again from the new state.
 */
import { ENABLE_PRO_GATES } from 'astro:env/server';
import { ApiError } from '@/lib/admin/errors';
import type { TeamCode } from '@/lib/draft/teams';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { evaluateTrade } from '@/lib/engine/cpuTrade';
import {
  currentSlot,
  IllegalMove,
  isUserTeam,
  type DraftConfig,
  type DraftState,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { advanceRoom, clockFor, roomState, undoTarget } from '@/lib/engine/roomDraft';
import { entitlementsFor } from '@/lib/entitlements';
import { loadSimulatorData } from '@/lib/simulator/data';
import { roomConfig, roomDraft, teamOwners } from './draft';
import type { CreateRoomInput, HostAction, ProposeInput } from './schemas';
import { call, expiredRooms, loadRoom, planOf, type StoredRoom } from './store';
import type { RoomMember, RoomTrade } from './types';

const ATTEMPTS = 4;
/** With nobody watching there is no reason to show CPU picks one at a time. */
const UNATTENDED_SEC = 30;

/** Runs a step again when the room changed between reading and writing. */
async function retried<T>(step: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (error) {
      if (error instanceof Conflict || attempt === ATTEMPTS) throw error;
      if (!(error instanceof ApiError && error.status === 409)) throw error;
    }
  }
}

/** A 409 that trying again cannot fix. */
class Conflict extends ApiError {
  constructor(message: string) {
    super(409, message);
  }
}

function memberOf(room: StoredRoom, userId: string): RoomMember {
  const member = room.members.find((m) => m.userId === userId);
  // The same answer as for a wrong code, so codes cannot be probed.
  if (!member) throw new ApiError(404, 'We could not find that room.');
  return member;
}

function hostOf(room: StoredRoom, userId: string): RoomMember {
  const member = memberOf(room, userId);
  if (room.hostId !== userId) throw new ApiError(403, 'Only the host can do that.');
  return member;
}

interface Draft {
  room: StoredRoom;
  config: DraftConfig;
  state: DraftState;
  owners: Map<TeamCode, RoomMember>;
}

function openDraft(room: StoredRoom): Draft {
  if (!room.board) throw new Conflict('The draft has not started yet.');
  const owners = teamOwners(room.members);
  const config = roomConfig(room.board, room, [...owners.keys()], room.board.seed);
  return { room, config, state: roomDraft(config, room), owners };
}

/** Slow drafts go straight to the next person. Live ones let everyone watch the CPU teams. */
const runsCpu = (room: StoredRoom) => room.mode === 'slow';
const clock = ({ room, config }: Draft, state: DraftState) =>
  clockFor(config, state, room.timerSec);

async function commitPicks(
  draft: Draft,
  next: DraftState,
  options: { by: string | null; auto: boolean; onlyExpired: boolean; note: string | null },
) {
  const { room, config, state } = draft;
  await call('commit_picks', {
    p_room: room.id,
    p_version: room.version,
    p_picks: next.picks.slice(state.picks.length).map((pick, index) => ({
      overall: pick.overall,
      round: pick.round,
      team: pick.team,
      prospect_id: pick.prospectId,
      user_id: index === 0 ? options.by : null,
      // CPU teams always pick for themselves. Auto means the CPU stood in for a person.
      auto: index === 0 && options.auto && isUserTeam(config, pick.team),
    })),
    p_clock_sec: clock(draft, next),
    p_done: !currentSlot(next),
    p_only_expired: options.onlyExpired,
    p_note: options.note,
  });
}

/** Ambiguous characters are left out, because codes get read aloud. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => CODE_LETTERS[byte % 32]).join('');
}

export function createRoom(userId: string, input: CreateRoomInput): Promise<string> {
  // A code that is already in use comes back as a conflict, and the next try has a new one.
  return retried(async () => {
    const code = newCode();
    await call('create_room', {
      p_code: code,
      p_user: userId,
      p_display_name: input.displayName,
      p_name: input.name,
      p_year: DRAFT_YEAR,
      p_rounds: input.rounds,
      p_mode: input.mode,
      p_timer_sec: input.timerSec,
      p_chaos: input.chaos,
    });
    return code;
  });
}

export async function joinRoom(code: string, userId: string, displayName: string) {
  const room = await loadRoom(code);
  // The host's plan sets the size. Someone already in is only changing their name.
  if (ENABLE_PRO_GATES && !room.members.some((member) => member.userId === userId)) {
    const { roomMembers } = entitlementsFor(await planOf(room.hostId), ENABLE_PRO_GATES);
    if (room.members.length >= roomMembers) throw new ApiError(422, 'This room is full.');
  }
  await call('join_room', { p_room: room.id, p_user: userId, p_display_name: displayName });
}

export async function claimTeam(code: string, userId: string, team: TeamCode, claimed: boolean) {
  const room = await loadRoom(code);
  memberOf(room, userId);
  await call('claim_team', { p_room: room.id, p_user: userId, p_team: team, p_claim: claimed });
}

export async function startRoom(code: string, userId: string) {
  const data = await loadSimulatorData();
  if (data.source !== 'database') {
    throw new ApiError(503, 'The draft board is not loaded yet, so rooms cannot start.');
  }
  await retried(async () => {
    const room = await loadRoom(code);
    hostOf(room, userId);
    if (room.status !== 'lobby') throw new Conflict('This draft has already started.');
    const slots = data.slots.filter((slot) => slot.round <= room.rounds);
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    const board = { slots, prospects: data.prospects, teams: data.teams };
    const config = roomConfig(board, room, [...teamOwners(room.members).keys()]);
    if (!slots.some((slot) => isUserTeam(config, slot.team))) {
      throw new ApiError(422, 'Nobody has a team with a pick in these rounds yet.');
    }
    await call('start_room', {
      p_room: room.id,
      p_version: room.version,
      p_seed: seed,
      p_slots: slots,
      p_prospects: data.prospects,
      p_teams: data.teams,
      p_clock_sec: clockFor(config, roomState(config, [], []), room.timerSec),
    });
  });
  await skipCpuTeams(code);
}

export function makeRoomPick(
  code: string,
  userId: string,
  { overall, prospectId }: { overall: number; prospectId: string },
) {
  return retried(async () => {
    const room = await loadRoom(code);
    memberOf(room, userId);
    const draft = openDraft(room);
    const slot = currentSlot(draft.state);
    if (slot?.overall !== overall) throw new Conflict(`Pick ${overall} is not on the clock.`);
    if (draft.owners.get(slot.team)?.userId !== userId) {
      throw new ApiError(403, `${slot.team} is not your team.`);
    }
    if (room.status === 'paused') throw new Conflict('The clock is paused.');
    if (draft.state.picks.some((pick) => pick.prospectId === prospectId)) {
      throw new Conflict('That player is already drafted.');
    }
    if (!room.board!.prospects.some((prospect) => prospect.id === prospectId)) {
      throw new ApiError(422, 'That player is not on this board.');
    }
    const next = advanceRoom(draft.config, draft.state, { prospectId, runCpu: runsCpu(room) });
    await commitPicks(draft, next, { by: userId, auto: false, onlyExpired: false, note: null });
  });
}

/**
 * Picks for whoever let the clock run out. Safe to call at any time and by anyone in the room:
 * the database checks the time itself, and only one call can win. Returns whether it picked.
 */
export async function advanceExpired(code: string, userId?: string): Promise<boolean> {
  const room = await loadRoom(code);
  if (userId) memberOf(room, userId);
  const late = room.deadlineAt ? (Date.parse(room.now) - Date.parse(room.deadlineAt)) / 1000 : -1;
  if (room.status !== 'active' || late < 0) return false;
  const draft = openDraft(room);
  const team = currentSlot(draft.state)!.team;
  const next = advanceRoom(draft.config, draft.state, {
    runCpu: runsCpu(room) || late > UNATTENDED_SEC,
  });
  try {
    await commitPicks(draft, next, {
      by: null,
      auto: true,
      onlyExpired: true,
      note: draft.owners.has(team) ? `Time ran out for ${team}, so the CPU picked` : null,
    });
    return true;
  } catch (error) {
    // Someone else got there first, which is just as good.
    if (error instanceof ApiError && error.status === 409) return false;
    throw error;
  }
}

/** After a change that may have put a CPU team on the clock in a slow draft. */
async function skipCpuTeams(code: string) {
  const room = await loadRoom(code);
  if (!runsCpu(room) || room.status !== 'active') return;
  const draft = openDraft(room);
  const slot = currentSlot(draft.state);
  if (!slot || isUserTeam(draft.config, slot.team)) return;
  const next = advanceRoom(draft.config, draft.state, { runCpu: true });
  await commitPicks(draft, next, { by: null, auto: true, onlyExpired: false, note: null });
}

export async function hostAction(code: string, userId: string, input: HostAction) {
  await retried(async () => {
    const room = await loadRoom(code);
    const host = hostOf(room, userId);
    if (input.action === 'pause' || input.action === 'resume') {
      const paused = input.action === 'pause';
      if (room.status !== (paused ? 'active' : 'paused')) {
        throw new Conflict(paused ? 'The clock is not running.' : 'The clock is not paused.');
      }
      const note = `${host.name} ${paused ? 'paused' : 'restarted'} the clock`;
      return call('pause_room', { p_room: room.id, p_paused: paused, p_note: note });
    }
    const draft = openDraft(room);
    const slot = currentSlot(draft.state);
    if (slot?.overall !== input.currentPick) throw new Conflict('The draft has moved on.');
    if (input.action === 'autopick') {
      if (room.status !== 'active') throw new Conflict('Restart the clock first.');
      const next = advanceRoom(draft.config, draft.state, { runCpu: runsCpu(room) });
      return commitPicks(draft, next, {
        by: null,
        auto: true,
        onlyExpired: false,
        note: `${host.name} had the CPU pick for ${slot.team}`,
      });
    }
    const back = undoTarget(draft.config, draft.state);
    if (back === null) throw new Conflict('There is no pick by anyone here to undo.');
    return call('undo_picks', {
      p_room: room.id,
      p_version: room.version,
      p_overall: back,
      p_clock_sec: room.timerSec,
      p_note: `${host.name} went back to pick ${back}`,
    });
  });
}

/** Leaving, or being removed by the host. The CPU takes over the person's teams. */
export async function removeMember(code: string, userId: string, target: string) {
  const room = await loadRoom(code);
  const by = memberOf(room, userId);
  if (target !== userId) hostOf(room, userId);
  const leaver = room.members.find((member) => member.userId === target);
  if (!leaver) return;
  const note = target === userId ? `${by.name} left` : `${by.name} removed ${leaver.name}`;
  await call('remove_member', { p_room: room.id, p_user: target, p_note: note });

  // Nobody is coming for the pick on the clock any more, so the CPU makes it now.
  if (room.status !== 'active') return;
  await retried(async () => {
    const draft = openDraft(await loadRoom(code));
    const slot = currentSlot(draft.state);
    if (draft.room.status !== 'active' || !slot || !leaver.teams.includes(slot.team)) return;
    const next = advanceRoom(draft.config, draft.state, { runCpu: runsCpu(room) });
    await commitPicks(draft, next, { by: null, auto: true, onlyExpired: false, note: null });
  });
}

/** Commits a trade both sides want, restarting the clock if the pick on it changed hands. */
async function settle(
  draft: Draft,
  trade: Omit<RoomTrade, 'id' | 'status' | 'atPick'>,
  id?: number,
) {
  const { room, config, state, owners } = draft;
  const slot = currentSlot(state)!;
  const after = roomState(
    config,
    state.picks.map((pick) => pick.prospectId),
    [...state.trades, { ...asProposal(trade), atPick: slot.overall }],
  );
  const moved = currentSlot(after)!.team !== slot.team;
  const who = (team: TeamCode) => {
    const owner = owners.get(team);
    return owner ? `${team} (${owner.name})` : team;
  };
  await call('settle_trade', {
    p_room: room.id,
    p_version: room.version,
    p_trade: id ?? null,
    p_from: trade.fromTeam,
    p_to: trade.toTeam,
    p_offered: trade.offered,
    p_requested: trade.requested,
    p_clock_sec: moved ? clock(draft, after) : null,
    p_note: `${who(trade.fromTeam)} and ${who(trade.toTeam)} made a trade`,
  });
}

const asProposal = (trade: ProposeInput | RoomTrade): TradeProposal => ({
  userTeam: trade.fromTeam,
  cpuTeam: trade.toTeam,
  userSends: trade.offered,
  cpuSends: trade.requested,
});

/** Turns the engine's refusals into errors the browser can show. */
function checkLegal(draft: Draft, trade: ProposeInput | RoomTrade) {
  const slot = currentSlot(draft.state);
  if (!slot || draft.room.status === 'completed') throw new Conflict('The draft is over.');
  try {
    // Rules only look at picks still to come, so a trade is tried on its own after the rest.
    draft.state.picks.forEach((pick) => {
      const used = [...trade.offered, ...trade.requested].some(
        (asset) => asset.kind === 'current' && asset.overall === pick.overall,
      );
      if (used) throw new IllegalMove(`Pick ${pick.overall} has been made`);
    });
    roomState(draft.config, [], [...draft.state.trades, { ...asProposal(trade), atPick: 1 }]);
  } catch (error) {
    if (error instanceof IllegalMove) throw new Conflict(`${error.message}.`);
    throw error;
  }
}

/** Offers a trade. A CPU team answers at once. Returns whether the trade is done. */
export async function proposeTrade(
  code: string,
  userId: string,
  input: ProposeInput,
): Promise<{ done: boolean }> {
  const done = await retried(async () => {
    const room = await loadRoom(code);
    memberOf(room, userId);
    const draft = openDraft(room);
    if (draft.owners.get(input.fromTeam)?.userId !== userId) {
      throw new ApiError(403, `${input.fromTeam} is not your team.`);
    }
    const other = draft.owners.get(input.toTeam);
    if (other?.userId === userId) throw new ApiError(422, 'Both of those teams are yours.');
    checkLegal(draft, input);
    if (other) {
      await call('propose_trade', {
        p_room: room.id,
        p_version: room.version,
        p_from: input.fromTeam,
        p_to: input.toTeam,
        p_offered: input.offered,
        p_requested: input.requested,
      });
      return false;
    }
    const verdict = evaluateTrade(draft.config, draft.state, asProposal(input));
    if (verdict.reaction !== 'accepts') throw new ApiError(422, verdict.reason!);
    await settle(draft, input);
    return true;
  });
  if (done) await skipCpuTeams(code);
  return { done };
}

export async function answerTrade(
  code: string,
  userId: string,
  tradeId: number,
  answer: 'accept' | 'reject' | 'withdraw',
) {
  await retried(async () => {
    const room = await loadRoom(code);
    memberOf(room, userId);
    const draft = openDraft(room);
    const trade = room.trades.find((t) => t.id === tradeId && t.status === 'pending');
    if (!trade) throw new Conflict('That offer is no longer open.');
    const decides = answer === 'withdraw' ? trade.fromTeam : trade.toTeam;
    if (draft.owners.get(decides)?.userId !== userId) {
      throw new ApiError(403, 'That offer is not yours to answer.');
    }
    if (answer !== 'accept') {
      const status = answer === 'reject' ? 'rejected' : 'withdrawn';
      return call('close_trade', { p_room: room.id, p_trade: tradeId, p_status: status });
    }
    checkLegal(draft, trade);
    return settle(draft, trade, tradeId);
  });
}

export async function postMessage(code: string, userId: string, body: string) {
  const room = await loadRoom(code);
  memberOf(room, userId);
  await call('post_room_message', { p_room: room.id, p_user: userId, p_body: body });
}

const SWEEP_LIMIT = 200;
const SWEEP_AT_ONCE = 6;

/** Runs every minute from the Worker's cron trigger, for rooms with nobody watching. */
export async function sweepExpiredRooms(): Promise<{ found: number; picked: number }> {
  const codes = await expiredRooms(SWEEP_LIMIT);
  const queue = [...codes];
  let picked = 0;
  await Promise.all(
    Array.from({ length: SWEEP_AT_ONCE }, async () => {
      for (let code = queue.shift(); code; code = queue.shift()) {
        try {
          if (await advanceExpired(code)) picked += 1;
        } catch (error) {
          // One broken room must not hold up the rest.
          console.error('Auto-pick failed', { code, error });
        }
      }
    }),
  );
  return { found: codes.length, picked };
}
