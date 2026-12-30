import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const take = (seed: number, count: number) => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng());
};

describe('seeded RNG', () => {
  it('replays the same sequence for the same seed', () => {
    expect(take(2027, 50)).toEqual(take(2027, 50));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(1, 10)).not.toEqual(take(2, 10));
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const values = take(7, 10_000);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(values.reduce((a, b) => a + b, 0) / values.length).toBeCloseTo(0.5, 1);
  });
});
