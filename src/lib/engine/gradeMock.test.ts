import { describe, expect, it } from 'vitest';
import { GRADES } from '@/lib/draft/display';
import {
  boardScore,
  combineGrades,
  gradeMock,
  letterFor,
  positionScore,
  tradeScore,
  type GradedPickInput,
} from './gradeMock';

const needs = { QB: 5, WR: 4, RB: 1 };
const make = (
  overall: number,
  rank: number,
  position: GradedPickInput['position'],
): GradedPickInput => ({ overall, rank, position, round: Math.ceil(overall / 32) });
const grade = (picks: GradedPickInput[], sent = 0, got = 0) =>
  gradeMock({ picks, needs, sent, got })!;

describe('gradeMock', () => {
  const steal = [make(12, 3, 'QB'), make(44, 25, 'WR')];
  const reach = [make(12, 60, 'RB'), make(44, 120, 'RB')];

  it('gives the same grade every time', () => {
    expect(grade(steal, 500, 520)).toEqual(grade(steal, 500, 520));
  });

  it('rewards value at a need and punishes reaches at a strength', () => {
    expect(grade(steal).letter).toMatch(/^A/);
    expect(grade(reach).letter).toMatch(/^[DF]/);
    expect(grade(steal).picks[0]!.note).toBe('Fell 9 spots past board rank, at a top need.');
    expect(grade(reach).picks[0]!.note).toBe(
      'Taken 48 spots ahead of board rank, at a spot you had covered.',
    );
    expect(grade([make(40, 40, 'S')]).picks[0]!.note).toBe(
      'Right around board rank, at a useful spot.',
    );
    expect(grade([make(2, 1, 'QB')]).picks[0]!.note).toMatch(/^Fell 1 spot past/);
  });

  it('weights the four categories 40, 30, 15 and 15', () => {
    const { breakdown, score } = grade(steal);
    expect(breakdown.map((row) => row.weight)).toEqual([40, 30, 15, 15]);
    const sum = breakdown.reduce((total, row) => total + (row.score * row.weight) / 100, 0);
    expect(score).toBeCloseTo(sum, 1);
  });

  it('counts a second player at the same position for less', () => {
    const twice = grade([make(12, 12, 'QB'), make(44, 44, 'QB')]);
    expect(twice.picks[1]!.score).toBeLessThan(twice.picks[0]!.score);
  });

  it('stays between 0 and 100 at the extremes', () => {
    for (const picks of [[make(250, 1, 'QB')], [make(1, 250, 'K')]]) {
      for (const [sent, got] of [
        [100, 900],
        [900, 0],
      ] as const) {
        const { score, breakdown } = grade(picks, sent, got);
        for (const value of [score, ...breakdown.map((row) => row.score)]) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('has nothing to say about a team with no picks', () => {
    expect(gradeMock({ picks: [], needs, sent: 10, got: 10 })).toBeNull();
  });
});

describe('the parts', () => {
  it('judges reaches by ratio', () => {
    expect(boardScore(20, 20)).toBe(75);
    expect(boardScore(5, 15)).toBeLessThan(boardScore(200, 210));
  });

  it('prefers premium positions early without punishing good value elsewhere', () => {
    expect(positionScore('OT', 1, false)).toBe(100);
    expect(positionScore('RB', 1, true)).toBe(80);
    expect(positionScore('RB', 1, false)).toBe(60);
    expect(positionScore('RB', 5, false)).toBe(80);
    expect(positionScore('K', 3, true)).toBe(30);
    expect(positionScore('K', 7, true)).toBe(75);
  });

  it('scores trades on net value', () => {
    expect(tradeScore(0, 0)).toBe(75);
    expect(tradeScore(500, 550)).toBe(100);
    expect(tradeScore(500, 450)).toBe(50);
  });

  it('covers every letter in order', () => {
    const letters = Array.from({ length: 101 }, (_, i) => letterFor(100 - i));
    expect([...new Set(letters)]).toEqual([...GRADES]);
  });
});

describe('combineGrades', () => {
  it('leans toward the team with the bigger picks', () => {
    const early = [make(1, 1, 'QB')];
    const late = [make(200, 250, 'RB')];
    const teams = [early, late].map((picks) => ({ picks, grade: grade(picks) }));
    const both = combineGrades(teams)!;
    const [a, b] = teams.map((team) => team.grade.score);
    expect(both.score).toBeGreaterThan((a! + b!) / 2);
    expect(both.score).toBeLessThan(a!);
    expect(both.breakdown).toHaveLength(4);
  });

  it('is empty without teams', () => {
    expect(combineGrades([])).toBeNull();
  });
});
