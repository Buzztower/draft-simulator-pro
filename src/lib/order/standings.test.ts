import { describe, expect, it } from 'vitest';
import type { LeagueGame } from '@/lib/engine/draftOrder';
import { buildStandings, formatPct, formatRecord } from './standings';

const game = (home: string, away: string, score: [number, number] | null): LeagueGame => ({
  gameType: 'REG',
  home,
  away,
  homeScore: score?.[0] ?? null,
  awayScore: score?.[1] ?? null,
});

describe('buildStandings', () => {
  const table = buildStandings([
    game('ARI', 'BUF', [10, 20]),
    game('ARI', 'KC', [7, 7]),
    game('ARI', 'DET', null),
    { ...game('BUF', 'KC', [30, 0]), gameType: 'WC' },
  ]);

  it('counts played regular season games only', () => {
    expect(formatRecord(table.ARI)).toBe('0-1-1');
    expect(formatRecord(table.BUF)).toBe('1-0');
    expect(formatRecord(table.DET)).toBe('0-0');
  });

  it('names the teams that are level', () => {
    expect(table.ARI.tiedWith).toEqual([]);
    expect(table.DET.tiedWith).toContain('CHI');
    expect(table.DET.tiedWith).not.toContain('DET');
  });
});

it('writes percentages the way standings do', () => {
  expect([formatPct(0.5), formatPct(1), formatPct(0)]).toEqual(['.500', '1.000', '.000']);
});
