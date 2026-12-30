import { describe, expect, it } from 'vitest';
import { playTo, testConfig } from '@/lib/engine/testDraft';
import { drawable } from '@/lib/og/cards';
import { isLate, scoreAgainstReality, whereabouts, type RealPickRecord } from './scores';
import type { RoomBoard } from './types';

const config = testConfig({}, 1);
const picks = playTo(config).picks;
const board: RoomBoard = { slots: [...config.slots], prospects: [...config.prospects], teams: [] };
const [one, two] = picks as [(typeof picks)[number], (typeof picks)[number]];
const room = {
  chaos: 'realistic' as const,
  trades: [],
  picks: [...picks],
  members: [
    { name: 'Ana', teams: [one.team] },
    { name: 'Watcher', teams: [] },
  ],
};
const player = config.prospects.find((p) => p.id === one.prospectId)!;
const record = (over: Partial<RealPickRecord> = {}): RealPickRecord => ({
  overall: 1,
  round: 1,
  team: one.team,
  name: player.name,
  position: player.position,
  school: player.school,
  prospectId: player.id,
  ...over,
});
const outcomes = (real: RealPickRecord[], late = new Set<number>()) =>
  scoreAgainstReality(room, board, real, late).standings[0]!.outcomes;

describe('a room against the real draft', () => {
  it('scores the picks of the teams each person ran, and leaves out watchers', () => {
    const { standings } = scoreAgainstReality(room, board, [record()], new Set());
    expect(standings.map(({ entry }) => entry.name)).toEqual(['Ana']);
    expect(standings[0]!.total).toBe(25);
    expect(standings[0]!.outcomes).toHaveLength(picks.filter((p) => p.team === one.team).length);
  });

  it('still knows a player whose id changed when the board was imported again', () => {
    expect(outcomes([record({ prospectId: crypto.randomUUID() })])[0]!.points).toBe(25);
    expect(outcomes([record({ prospectId: null, name: 'Nobody Known' })])[0]!.points).toBe(5);
  });

  it('follows trades made in the room', () => {
    const traded = {
      ...room,
      trades: [
        {
          id: 1,
          fromTeam: one.team,
          toTeam: two.team,
          offered: [{ kind: 'current' as const, overall: 1 }],
          requested: [{ kind: 'current' as const, overall: 2 }],
          status: 'accepted' as const,
          atPick: 1,
        },
      ],
    };
    const [score] = scoreAgainstReality(traded, board, [record()], new Set()).standings;
    expect(score!.outcomes[0]!.pick.overall).toBe(2);
  });

  it('says where each player went', () => {
    expect(whereabouts(outcomes([record({ overall: 12 })])[0]!, 0)).toBe(
      `Went 12th to ${one.team}`,
    );
    const waiting = outcomes([])[0]!;
    expect(whereabouts(waiting, 0)).toBe('Not taken yet');
    expect(whereabouts(waiting, 40)).toBe('Not taken in the first 40');
    expect(whereabouts(outcomes([record()], new Set([1]))[0]!, 1)).toBe(
      'Picked after the draft began',
    );
  });

  it('counts picks up to the moment the draft starts', () => {
    expect(isLate('2027-04-29T23:59:59.999Z')).toBe(false);
    expect(isLate('2027-04-30T00:00:00+00:00')).toBe(true);
  });
});

it('drops letters the card cannot draw', () => {
  expect(drawable('Dvořák 🏈', 'x')).toBe('Dvořák');
  expect(drawable('🏈🏈', 'A friend')).toBe('A friend');
});
