import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PICK_VALUES,
  futurePickValue,
  LAST_PICK,
  packageValue,
  pickValue,
} from './tradeCurve';

describe('curve', () => {
  it('runs from 1000 at pick 1 to 5 at pick 262', () => {
    expect(LAST_PICK).toBe(262);
    expect(DEFAULT_PICK_VALUES).toHaveLength(262);
    expect(pickValue(1)).toBe(1000);
    expect(pickValue(262)).toBe(5);
  });

  it('falls at every pick', () => {
    for (let pick = 2; pick <= LAST_PICK; pick++)
      expect(pickValue(pick)).toBeLessThan(pickValue(pick - 1));
  });

  it('gives picks past the end the last value', () => expect(pickValue(270)).toBe(5));

  it.each([0, -1, 1.5, NaN])('rejects pick %s', (pick) =>
    expect(() => pickValue(pick)).toThrow(RangeError),
  );
});

describe('future picks', () => {
  it('values next year as one round later, mid-round', () => {
    expect(futurePickValue(2, 1)).toBe(pickValue(80));
    expect(futurePickValue(1, 2)).toBe(pickValue(80));
    expect(futurePickValue(1, 0)).toBe(pickValue(16));
  });

  it('loses value every year until it reaches the floor', () => {
    expect(futurePickValue(1, 1)).toBeGreaterThan(futurePickValue(1, 2));
    expect(futurePickValue(7, 3)).toBe(5);
  });

  it('rejects past years', () => expect(() => futurePickValue(1, -1)).toThrow(RangeError));
});

describe('packages', () => {
  it('adds both kinds of pick', () => {
    expect(packageValue([])).toBe(0);
    expect(
      packageValue([
        { kind: 'current', overall: 10 },
        { kind: 'future', round: 1, yearsAway: 1 },
      ]),
    ).toBeCloseTo(pickValue(10) + pickValue(48), 2);
  });

  it('uses the values it is given', () => {
    const values = [100, 50];
    expect(
      packageValue(
        [
          { kind: 'current', overall: 1 },
          { kind: 'current', overall: 9 },
        ],
        values,
      ),
    ).toBe(150);
  });
});
