import { describe, expect, it } from 'vitest';
import { applyTrade, createDraft, currentSlot, ownerOf, type CompletedTrade } from './mockDraft';
import { advanceRoom, clockFor, CPU_CLOCK_SEC, roomState, undoTarget } from './roomDraft';
import { future, pick, playTo, testConfig } from './testDraft';

const base = testConfig({}, 1);
const [first, second, third] = base.slots;
/** The first and third teams belong to people, and the rest to the CPU. */
const config = { ...base, userTeams: [first!.team, third!.team] };
const start = createDraft(config);
const [best, next] = config.prospects;

const swap: CompletedTrade = {
  userTeam: first!.team,
  cpuTeam: third!.team,
  userSends: [pick(1)],
  cpuSends: [pick(3), future(1, 2, third!.team)],
  atPick: 1,
};

describe('rebuilding a room', () => {
  it('matches the draft it was stored from', () => {
    const solo = { ...base, userTeams: [first!.team] };
    const played = playTo(solo, 6, applyTrade(solo, start, swap));
    const ids = played.picks.map((made) => made.prospectId);
    expect(roomState(solo, ids, played.trades)).toEqual(played);
  });

  it('moves picks between two people', () => {
    const state = roomState(config, [], [swap]);
    expect(currentSlot(state)!.team).toBe(third!.team);
    expect(ownerOf(state, pick(3))).toBe(first!.team);
    expect(ownerOf(state, future(1, 2, third!.team))).toBe(first!.team);
    expect(state.trades).toEqual([swap]);
  });

  it('keeps a trade agreed after a pick that was then undone', () => {
    const later = { ...swap, userSends: [pick(5)], userTeam: config.slots[4]!.team, atPick: 4 };
    const state = roomState(config, [best!.id], [later]);
    expect(currentSlot(state)!.overall).toBe(2);
    expect(state.slots[4]!.team).toBe(third!.team);
  });
});

describe('advancing', () => {
  it('takes the player a person chose and leaves the next team to its clock', () => {
    const state = advanceRoom(config, start, { prospectId: next!.id, runCpu: false });
    expect(state.picks.map((made) => made.prospectId)).toEqual([next!.id]);
    expect(currentSlot(state)!.team).toBe(second!.team);
  });

  it('chooses for whoever ran out of time, the same way every time', () => {
    const once = advanceRoom(config, start, { runCpu: false });
    expect(once.picks).toHaveLength(1);
    expect(advanceRoom(config, start, { runCpu: false })).toEqual(once);
  });

  it('runs the CPU teams up to the next person, or to the end', () => {
    const state = advanceRoom(config, start, { runCpu: true });
    expect(currentSlot(state)!.overall).toBe(3);
    const solo = { ...config, userTeams: [first!.team] };
    const over = advanceRoom(solo, start, { runCpu: true });
    const mine = solo.slots.filter((slot) => slot.team === first!.team);
    expect(currentSlot(over)?.overall).toBe(mine[1]?.overall);
  });

  it('gives people the full clock and CPU teams a short one', () => {
    expect(clockFor(config, start, 60)).toBe(60);
    const state = advanceRoom(config, start, { runCpu: false });
    expect(clockFor(config, state, 60)).toBe(CPU_CLOCK_SEC);
    expect(clockFor(config, playTo(config), 60)).toBe(CPU_CLOCK_SEC);
  });
});

describe('undo', () => {
  it('goes back to the last pick for a person, past the CPU picks after it', () => {
    expect(undoTarget(config, start)).toBeNull();
    expect(undoTarget(config, playTo(config, 3))).toBe(1);
    expect(undoTarget(config, playTo(config, 4))).toBe(3);
  });
});
