import { describe, expect, it } from 'vitest';
import { evaluateTrade } from '@/lib/engine/cpuTrade';
import type { CompletedTrade } from '@/lib/engine/mockDraft';
import { future, pick, playTo } from '@/lib/engine/testDraft';
import { loadBaseline, toSlots } from './baseline';
import { buildConfig, replayDraft } from './replay';
import { assetLabel, buildReport } from './report';
import { readSettings, saveMockSchema } from './schemas';
import { settingsQuery } from './settings';
import type { MockSettings } from './types';

const data = loadBaseline();
const settings: MockSettings = {
  teams: ['DET', 'KC'],
  rounds: 3,
  chaos: 'wild',
  speed: 'fast',
  seed: 4_000_000_000,
  needs: { DET: { QB: 5, RB: 1 } },
  cap: { KC: -12.5 },
};
const config = buildConfig(settings, data);
const ids = (state: ReturnType<typeof playTo>) => state.picks.map((p) => p.prospectId);

describe('bundled data', () => {
  it('is a whole draft: 32 teams, seven rounds and enough prospects', () => {
    expect(data.teams).toHaveLength(32);
    expect(data.slots.at(-1)!.round).toBe(7);
    expect(data.prospects.length).toBeGreaterThan(data.slots.length);
    expect(data.slots.map((slot) => slot.overall)).toEqual(data.slots.map((_, i) => i + 1));
  });

  it('numbers picks inside each round', () => {
    const slots = toSlots([
      { round: 1, team: 'KC' },
      { round: 1, team: 'SF' },
      { round: 2, team: 'KC' },
    ]);
    expect(slots.map((slot) => slot.pickInRound)).toEqual([1, 2, 1]);
  });
});

describe('settings in the URL', () => {
  it('survive the round trip', () => {
    expect(readSettings(new URLSearchParams(settingsQuery(settings)))).toEqual(settings);
  });

  it('fill in defaults', () => {
    expect(readSettings(new URLSearchParams('teams=DET'))).toEqual({
      teams: ['DET'],
      rounds: 3,
      chaos: 'balanced',
      speed: 'normal',
      seed: 0,
      needs: {},
      cap: {},
    });
  });

  it.each([
    '',
    'teams=XXX',
    'teams=DET,DET',
    'teams=DET&rounds=9',
    'teams=DET&seed=-1',
    'teams=DET&chaos=mad',
    'teams=DET&need=DET:QB:9',
    'teams=DET&need=nonsense',
    'teams=DET&cap=DET:lots',
  ])('reject %s', (query) => {
    expect(readSettings(new URLSearchParams(query))).toBeNull();
  });
});

describe('replaying a draft', () => {
  const full = playTo(config);
  const swap: CompletedTrade = {
    userTeam: 'DET',
    cpuTeam: 'CHI',
    atPick: 5,
    userSends: [pick(29)],
    cpuSends: [pick(30)],
  };

  it('uses the chosen needs over the usual ones', () => {
    expect(config.needs.DET).toMatchObject({ QB: 5, RB: 1 });
    expect(Object.keys(config.needs.DET!)).toHaveLength(11);
  });

  it('rebuilds the same draft', () => {
    expect(replayDraft(config, ids(full), [])).toEqual(full);
  });

  it('accepts a trade the CPU team would make', () => {
    const state = replayDraft(config, ids(full), [swap]);
    expect(state.slots[29]!.team).toBe('DET');
    expect(state.trades).toEqual([swap]);
  });

  it('refuses made-up picks and trades', () => {
    const picks = ids(full);
    expect(() => replayDraft(config, ['nobody', ...picks.slice(1)], [])).toThrow(
      'not on the board',
    );
    expect(() => replayDraft(config, [picks[1]!, ...picks.slice(1)], [])).toThrow('already');
    const robbery = { ...swap, userSends: [future(2, 4, 'DET')], cpuSends: [pick(30)] };
    expect(evaluateTrade(config, playTo(config, 5), robbery).reaction).toBe('refuses');
    expect(() => replayDraft(config, picks, [robbery])).toThrow('would not agree');
    expect(() => replayDraft(config, picks, [{ ...swap, atPick: 250 }])).toThrow('out of order');
  });
});

describe('the report', () => {
  const report = buildReport(config, playTo(config), 3);

  it('grades only the user picks, and is the same every time', () => {
    const graded = report.picks.filter((p) => p.grade);
    expect(new Set(graded.map((p) => p.team))).toEqual(new Set(['DET', 'KC']));
    expect(report.overall!.breakdown).toHaveLength(4);
    expect(report.teamGrades).toHaveLength(2);
    expect(buildReport(config, playTo(config), 3)).toEqual(report);
  });

  it('has no grade when the user has no picks', () => {
    const none = buildConfig(
      { ...settings, teams: ['DET'], rounds: 1 },
      {
        ...data,
        slots: data.slots.filter((slot) => slot.team !== 'DET'),
      },
    );
    expect(buildReport(none, playTo(none), 1).overall).toBeNull();
  });

  it('names picks the way people say them', () => {
    expect(assetLabel(pick(38), 'DET')).toBe('Pick 38');
    expect(assetLabel(future(1, 1, 'DET'), 'DET')).toBe('2028 1st');
    expect(assetLabel(future(2, 4, 'KC'), 'DET')).toBe('2029 4th from KC');
  });
});

describe('the save request', () => {
  const body = {
    settings,
    slots: config.slots.map(({ round, team }) => ({ round, team })),
    picks: ids(playTo(config)),
    trades: [],
  };

  it('accepts a finished draft', () => {
    expect(saveMockSchema.safeParse(body).success).toBe(true);
  });

  it('rejects extra fields, such as a grade, and shuffled rounds', () => {
    expect(saveMockSchema.safeParse({ ...body, grade: 'A+' }).success).toBe(false);
    expect(saveMockSchema.safeParse({ ...body, slots: [...body.slots].reverse() }).success).toBe(
      false,
    );
  });
});
