import { describe, expect, it } from 'vitest';
import { future, pick, testConfig } from '@/lib/engine/testDraft';
import { loadBaseline } from '@/lib/simulator/baseline';
import { roomConfig, roomDraft, secondsLeft, teamOwners } from './draft';
import { roomStandings } from './report';
import { createRoomSchema, joinSchema, proposeSchema } from './schemas';
import { timerLabel, type RoomSnapshot } from './types';

const data = loadBaseline();
const slots = testConfig({}, 1).slots;
const board = { teams: data.teams, prospects: data.prospects, slots: [...slots] };
const [first, second] = [slots[0]!.team, slots[1]!.team];
const person = (name: string, teams: RoomSnapshot['members'][number]['teams']) => ({
  userId: name,
  name,
  teams,
});
const room: RoomSnapshot = {
  id: 'r',
  code: 'ABC234',
  name: 'Test',
  hostId: 'Ana',
  draftYear: 2027,
  rounds: 1,
  mode: 'live',
  timerSec: 60,
  chaos: 'balanced',
  status: 'completed',
  version: 1,
  currentPick: 1,
  deadlineAt: null,
  clockLeftSec: null,
  now: '2027-01-01T00:00:00Z',
  members: [person('Ana', [first]), person('Ben', [second]), person('Cam', [])],
  // Ben takes the best player second. Ana reaches a long way with the first pick.
  picks: [data.prospects[90]!, data.prospects[0]!].map(({ id }, index) => ({
    overall: index + 1,
    prospectId: id,
    userId: null,
    auto: false,
  })),
  trades: [],
  messages: [],
};

describe('rooms', () => {
  it('knows who runs what', () => {
    const owners = teamOwners(room.members);
    expect(owners.get(first)?.name).toBe('Ana');
    expect(owners.size).toBe(2);
  });

  it('ignores offers that are still waiting', () => {
    const trade = {
      id: 1,
      fromTeam: first,
      toTeam: second,
      offered: [pick(1)],
      requested: [pick(2), future(1, 1, second)],
      status: 'pending' as const,
      atPick: null,
    };
    const config = roomConfig(board, room, []);
    expect(roomDraft(config, { picks: [], trades: [trade] }).slots[0]!.team).toBe(first);
    const done = { ...trade, status: 'accepted' as const, atPick: 1 };
    expect(roomDraft(config, { picks: [], trades: [done] }).slots[0]!.team).toBe(second);
  });

  it('ranks people who ran a team, best grade first', () => {
    const standings = roomStandings(room, board);
    expect(standings.map(({ place, member }) => [place, member.name])).toEqual([
      [1, 'Ben'],
      [2, 'Ana'],
    ]);
  });

  it('counts a trade between two people for both of them', () => {
    const lopsided = {
      id: 1,
      fromTeam: first,
      toTeam: second,
      offered: [future(1, 1, first)],
      requested: [future(2, 4, second)],
      status: 'accepted' as const,
      atPick: 1,
    };
    const trades = (withTrade: RoomSnapshot) =>
      Object.fromEntries(
        roomStandings(withTrade, board).map(({ member, report }) => [
          member.name,
          report.overall!.breakdown.find((row) => row.label === 'Trades')!.score,
        ]),
      );
    const before = trades(room);
    const after = trades({ ...room, trades: [lopsided] });
    expect(after.Ana).toBeLessThan(before.Ana!);
    expect(after.Ben).toBeGreaterThan(before.Ben!);
  });

  it('measures the clock against the server, and holds it while paused', () => {
    const now = Date.parse('2027-01-01T00:00:00Z');
    const clock = { deadlineAt: '2027-01-01T00:00:30Z', clockLeftSec: null };
    expect(secondsLeft(clock, now)).toBe(30);
    expect(secondsLeft(clock, now + 60_000)).toBe(0);
    expect(secondsLeft({ deadlineAt: null, clockLeftSec: 12 }, now)).toBe(12);
  });

  it('labels the clocks', () => {
    expect([30, 60, 300, 14400].map(timerLabel)).toEqual(['30 sec', '1 min', '5 min', '4 hours']);
  });
});

describe('room input', () => {
  const input = { name: 'A', displayName: 'B', rounds: 1, mode: 'live', chaos: 'wild' };
  it('only takes a clock that fits the draft type', () => {
    expect(createRoomSchema.safeParse({ ...input, timerSec: 60 }).success).toBe(true);
    expect(createRoomSchema.safeParse({ ...input, timerSec: 14400 }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...input, timerSec: 1 }).success).toBe(false);
  });

  it('refuses blank names and hidden characters', () => {
    expect(joinSchema.safeParse({ displayName: '   ' }).success).toBe(false);
    expect(joinSchema.safeParse({ displayName: 'Ana\u202e' }).success).toBe(false);
    expect(joinSchema.parse({ displayName: ' Zoë ' }).displayName).toBe('Zoë');
  });

  it('refuses a trade with yourself', () => {
    const side = [pick(1)];
    const trade = { fromTeam: 'DET', toTeam: 'DET', offered: side, requested: side };
    expect(proposeSchema.safeParse(trade).success).toBe(false);
  });
});
