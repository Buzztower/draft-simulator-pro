import { describe, expect, it } from 'vitest';
import { positionUnit } from '@/lib/draft/display';
import { chooseCpuPick, fitScore, positionLimit } from './cpuDraft';
import { createDraft, draftedPositions, type Chaos } from './mockDraft';
import { playTo, testConfig } from './testDraft';

const CHAOS: Chaos[] = ['realistic', 'balanced', 'wild'];

const averageGap = (chaos: Chaos) => {
  let gap = 0;
  let picks = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const config = testConfig({ seed, chaos }, 2);
    const rank = new Map(config.prospects.map((p) => [p.id, p.rank]));
    for (const made of playTo(config).picks) {
      gap += Math.abs(rank.get(made.prospectId)! - made.overall);
      picks++;
    }
  }
  return gap / picks;
};

describe('chooseCpuPick', () => {
  it('replays the same draft from the same seed, and a different one from another', () => {
    const picks = (seed: number) => playTo(testConfig({ seed })).picks;
    expect(picks(5)).toEqual(picks(5));
    expect(picks(5)).not.toEqual(picks(6));
  });

  it.each(CHAOS)('never drafts absurd duplicates on %s', (chaos) => {
    for (let seed = 1; seed <= 25; seed++) {
      const config = testConfig({ seed, chaos }, 7);
      const early = playTo(config, config.slots.find((slot) => slot.round === 4)!.overall);
      const all = playTo(config, Infinity, early);
      expect(new Set(all.picks.map((p) => p.prospectId)).size).toBe(config.slots.length);
      for (const team of new Set(config.slots.map((slot) => slot.team))) {
        const inThree = draftedPositions(config, early, team);
        const total = draftedPositions(config, all, team);
        expect(inThree.filter((p) => p === 'QB').length).toBeLessThanOrEqual(1);
        expect(inThree.some((p) => positionUnit(p) === 'special')).toBe(false);
        for (const position of new Set(total)) {
          const early = inThree.filter((p) => p === position).length;
          expect(early).toBeLessThanOrEqual(2);
          expect(total.filter((p) => p === position).length).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it('strays further from the board as chaos rises', () => {
    const [realistic, balanced, wild] = CHAOS.map(averageGap);
    expect(realistic).toBeLessThan(balanced!);
    expect(balanced).toBeLessThan(wild!);
    expect(realistic).toBeLessThan(6);
  });

  it('takes the best player left when every position is full', () => {
    const base = testConfig();
    const prospects = base.prospects.filter((p) => p.position === 'QB').slice(0, 2);
    const slots = [1, 2].map((overall) => ({
      overall,
      round: 1,
      pickInRound: overall,
      team: 'KC' as const,
    }));
    const config = testConfig({ prospects, slots, needs: {} });
    expect(playTo(config).picks).toHaveLength(2);
  });

  it('fails when nobody is left or the draft is over', () => {
    const empty = testConfig({ prospects: [] });
    expect(() => chooseCpuPick(empty, createDraft(empty))).toThrow('nobody left');
    const config = testConfig({}, 1);
    expect(() => chooseCpuPick(config, playTo(config))).toThrow('nobody left');
  });
});

describe('what a team looks for', () => {
  const qb = { id: 'a', rank: 10, position: 'QB' as const };
  const rb = { id: 'b', rank: 10, position: 'RB' as const };

  it('raises needs and early premium positions', () => {
    expect(fitScore(rb, 5, 1)).toBeGreaterThan(fitScore(rb, 1, 1));
    expect(fitScore(qb, 5, 1)).toBeGreaterThan(fitScore(rb, 5, 1));
    expect(fitScore(qb, 5, 4)).toBe(fitScore(rb, 5, 4));
    expect(fitScore({ ...qb, position: 'DT' }, 3, 1)).toBeGreaterThan(fitScore(rb, 3, 1));
  });

  it('all but rules out a quarterback for a team that has one', () => {
    expect(fitScore(qb, 1, 1)).toBeLessThan(fitScore(rb, 1, 1) * 0.8);
  });

  it('limits how many of a position it takes', () => {
    expect(positionLimit('K', 4)).toBe(0);
    expect(positionLimit('K', 5)).toBe(1);
    expect(positionLimit('QB', 5)).toBe(1);
    expect(positionLimit('QB', 6)).toBe(2);
    expect(positionLimit('WR', 3)).toBe(2);
    expect(positionLimit('WR', 4)).toBe(3);
  });
});
