import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseColorTokens } from './contrast';
import { TEAMS } from './draft/teams';

const tokens = parseColorTokens(readFileSync('src/styles/tokens.css', 'utf8'));
const ratio = (a: string, b: string) => contrastRatio(tokens[a]!, tokens[b]!);

describe('contrastRatio', () => {
  it('matches the WCAG extremes', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#123456', '#123456')).toBe(1);
  });
});

describe('token contrast (WCAG AA)', () => {
  const backgrounds = ['canvas', 'surface', 'elevated', 'hover'];
  const text = [
    'primary',
    'secondary',
    'emerald',
    'amber',
    'cyan',
    'offense',
    'defense',
    'special',
  ];
  it.each(text.flatMap((t) => backgrounds.map((b) => [t, b] as const)))(
    '%s on %s is at least 4.5:1',
    (t, b) => expect(ratio(t, b)).toBeGreaterThanOrEqual(4.5),
  );

  it.each(['canvas', 'surface'])('red on %s is at least 4.5:1', (b) =>
    expect(ratio('red', b)).toBeGreaterThanOrEqual(4.5),
  );

  it.each(['emerald', 'amber'])('canvas text on a %s button is at least 4.5:1', (b) =>
    expect(ratio('canvas', b)).toBeGreaterThanOrEqual(4.5),
  );

  it('keeps every team strip visible against the badge', () => {
    for (const team of TEAMS)
      expect(contrastRatio(team.accent, tokens.elevated!)).toBeGreaterThanOrEqual(3);
  });
});
