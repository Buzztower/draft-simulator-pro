import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entitlementsFor, MOST_ROOM_MEMBERS, PLANS, type Plan } from './entitlements';

const everyone = [...(Object.keys(PLANS) as Plan[]), null, undefined];

it('gives everyone everything while the gates are off', () => {
  for (const plan of everyone) expect(entitlementsFor(plan, false)).toEqual(PLANS.pro);
});

describe('with the gates on', () => {
  it('limits free plans and guests', () => {
    for (const plan of ['free', null, undefined] as const) {
      expect(entitlementsFor(plan, true)).toEqual({
        cpuTradesPerMock: 3,
        roomMembers: 8,
        customBoards: false,
        adFree: false,
      });
    }
  });
  it('opens everything to paying plans', () => {
    for (const plan of ['pro', 'season_pass'] as const) {
      expect(entitlementsFor(plan, true)).toMatchObject({
        cpuTradesPerMock: Infinity,
        customBoards: true,
        adFree: true,
      });
    }
  });
});

it('knows the same plans and room size as the database', () => {
  const schema = readFileSync('supabase/migrations/0001_initial_schema.sql', 'utf8');
  const [, plans] = /plan in \(([^)]+)\)/.exec(schema)!;
  expect(plans!.replaceAll("'", '').split(', ').sort()).toEqual(Object.keys(PLANS).sort());
  const rooms = readFileSync('supabase/migrations/0004_draft_rooms.sql', 'utf8');
  expect(rooms).toContain(`where room_id = p_room) >= ${MOST_ROOM_MEMBERS} then`);
});

it('is off unless someone turns it on', () => {
  const config = readFileSync('astro.config.mjs', 'utf8');
  expect(/ENABLE_PRO_GATES: envField\.boolean\(\{[^}]*default: false/.test(config)).toBe(true);
  expect(readFileSync('.env.example', 'utf8')).toContain('ENABLE_PRO_GATES=false');
});
