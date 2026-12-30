import { describe, expect, it } from 'vitest';
import {
  applyTrade,
  assetKey,
  availableProspects,
  createDraft,
  currentSlot,
  draftedPositions,
  IllegalMove,
  makePick,
  needLevel,
  nextUserSlot,
  ownerOf,
  teamAssets,
  type TradeProposal,
} from './mockDraft';
import { future, pick, playTo, testConfig } from './testDraft';

const config = testConfig();
const start = createDraft(config);
const first = config.slots[0]!;
const mine = config.slots.filter((slot) => slot.team === 'DET').map((slot) => slot.overall);
const trade = (changes: Partial<TradeProposal> = {}): TradeProposal => ({
  userTeam: 'DET',
  cpuTeam: first.team,
  userSends: [pick(mine[0]!), future(1, 1, 'DET')],
  cpuSends: [pick(1), future(2, 2, first.team)],
  ...changes,
});

describe('making picks', () => {
  it('moves the clock and takes the player off the board', () => {
    const [top] = config.prospects;
    const state = makePick(config, start, top!.id);
    expect(currentSlot(state)?.overall).toBe(2);
    expect(state.picks[0]).toEqual({ ...first, prospectId: top!.id });
    expect(availableProspects(config, state)).toHaveLength(config.prospects.length - 1);
    expect(draftedPositions(config, state, first.team)).toEqual([top!.position]);
    expect(start.picks).toHaveLength(0);
  });

  it('refuses a player who is taken or unknown, and any pick after the last', () => {
    const [top] = config.prospects;
    const state = makePick(config, start, top!.id);
    expect(() => makePick(config, state, top!.id)).toThrow('already drafted');
    expect(() => makePick(config, state, 'nobody')).toThrow('not on the board');
    const over = playTo(config);
    expect(currentSlot(over)).toBeUndefined();
    expect(() => makePick(config, over, 'nobody')).toThrow(IllegalMove);
    expect(() => applyTrade(config, over, trade())).toThrow('over');
  });

  it('finds the next pick the user makes', () => {
    expect(nextUserSlot(config, start)?.overall).toBe(mine[0]);
    expect(nextUserSlot(config, playTo(config))).toBeUndefined();
  });
});

describe('need levels', () => {
  it('drops as the position is filled, faster where one player is enough', () => {
    const needs = { WR: 5, QB: 5 };
    expect(needLevel(needs, 'WR', [])).toBe(5);
    expect(needLevel(needs, 'WR', ['WR'])).toBe(3);
    expect(needLevel(needs, 'QB', ['QB'])).toBe(1);
    expect(needLevel(needs, 'QB', ['QB', 'QB'])).toBe(0);
  });

  it('treats an unknown need as average', () => {
    expect(needLevel({}, 'S', [])).toBe(3);
    expect(needLevel(undefined, 'S', [])).toBe(3);
  });
});

describe('trades', () => {
  it('swaps current and future picks and records when it happened', () => {
    const state = applyTrade(config, start, trade());
    expect(currentSlot(state)?.team).toBe('DET');
    expect(ownerOf(state, pick(mine[0]!))).toBe(first.team);
    expect(ownerOf(state, future(1, 1, 'DET'))).toBe(first.team);
    expect(state.trades).toEqual([{ ...trade(), atPick: 1 }]);
    const keys = teamAssets(state, 'DET').map(assetKey);
    expect(keys).toContain('pick-1');
    expect(keys).toContain(`year2-round2-${first.team}`);
    expect(keys).not.toContain('year1-round1-DET');
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('lets a future pick be traded back to where it came from', () => {
    const there = applyTrade(config, start, trade());
    const back = applyTrade(
      config,
      there,
      trade({ userSends: [pick(1)], cpuSends: [future(1, 1, 'DET')] }),
    );
    const keys = teamAssets(back, 'DET').map(assetKey);
    expect(keys.filter((key) => key === 'year1-round1-DET')).toHaveLength(1);
  });

  it.each([
    ['a team the user does not run', { userTeam: 'KC' as const }, 'one of your teams'],
    ['two user teams', { cpuTeam: 'DET' as const }, 'one of your teams'],
    ['an empty side', { userSends: [] }, 'Each side'],
    ['too many picks', { userSends: Array.from({ length: 7 }, () => pick(40)) }, 'Each side'],
    ['the same pick twice', { userSends: [pick(mine[0]!), pick(mine[0]!)] }, 'once'],
    ['a pick the team does not own', { userSends: [pick(1)] }, 'does not own'],
    ['a pick that does not exist', { userSends: [pick(900)] }, 'does not own'],
  ])('refuses %s', (_, changes, message) => {
    expect(() => applyTrade(config, start, trade(changes))).toThrow(message);
  });

  it('refuses a pick that has been made', () => {
    const state = playTo(config, 2);
    expect(() => applyTrade(config, state, trade())).toThrow('does not own');
  });
});
