import { describe, expect, it } from 'vitest';
import {
  clockTone,
  formatClock,
  formatSlot,
  GRADES,
  gradeTone,
  positionUnit,
  tradeBalance,
  valueDelta,
  ordinal,
} from './display';
import { TEAMS } from './teams';

describe('teams', () => {
  it('has 32 unique teams, four per division', () => {
    expect(new Set(TEAMS.map((t) => t.code)).size).toBe(32);
    const divisions = Map.groupBy(TEAMS, (t) => `${t.conference} ${t.division}`);
    expect(divisions.size).toBe(8);
    expect([...divisions.values()].every((teams) => teams.length === 4)).toBe(true);
  });

  it('fits the database checks and gives each team its own accent', () => {
    expect(TEAMS.every((t) => /^[A-Z]{2,3}$/.test(t.code))).toBe(true);
    expect(TEAMS.every((t) => /^#[0-9a-f]{6}$/.test(t.accent))).toBe(true);
    expect(new Set(TEAMS.map((t) => t.accent)).size).toBe(32);
  });
});

describe('clock', () => {
  it.each([
    [84, '1:24'],
    [9.2, '0:10'],
    [0, '0:00'],
    [-3, '0:00'],
    [5400, '1:30:00'],
  ])('formats %s seconds as %s', (seconds, label) => expect(formatClock(seconds)).toBe(label));

  it('turns amber under 20 seconds and red under 10', () => {
    expect([20, 19, 10, 9].map(clockTone)).toEqual(['emerald', 'amber', 'amber', 'red']);
  });
});

describe('labels', () => {
  it('maps positions to units', () => {
    expect((['OT', 'EDGE', 'LS'] as const).map(positionUnit)).toEqual([
      'offense',
      'defense',
      'special',
    ]);
  });

  it('maps every grade to a tone', () => {
    expect([...new Set(GRADES.map(gradeTone))]).toEqual(['emerald', 'cyan', 'amber', 'red']);
  });

  it('pads the slot', () => expect(formatSlot(2, 6)).toBe('2.06'));

  it('labels value, reach and even picks', () => {
    expect(valueDelta(20, 8)).toEqual({ label: '+12 Value', tone: 'emerald' });
    expect(valueDelta(10, 18)).toEqual({ label: '\u22128 Reach', tone: 'red' });
    expect(valueDelta(10, 12).label).toBe('On board');
  });
});

describe('tradeBalance', () => {
  it('handles an empty trade', () => expect(tradeBalance(0, 0).verdict).toBe('empty'));
  it('calls small gaps even', () => expect(tradeBalance(640, 645).verdict).toBe('even'));
  it('reports gains and losses', () => {
    expect(tradeBalance(400, 500)).toEqual({ percent: 20, net: 100, verdict: 'gain' });
    expect(tradeBalance(500, 400)).toEqual({ percent: -20, net: -100, verdict: 'loss' });
    expect(tradeBalance(100, 0).percent).toBe(-100);
  });
});

it('writes places as words do', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111, 233].map(ordinal)).toEqual([
    '1st',
    '2nd',
    '3rd',
    '4th',
    '11th',
    '12th',
    '13th',
    '21st',
    '102nd',
    '111th',
    '233rd',
  ]);
});
