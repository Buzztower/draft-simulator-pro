import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseColorTokens } from '@/lib/contrast';
import { color } from './theme';

it('matches the design tokens', () => {
  const tokens = parseColorTokens(readFileSync('src/styles/tokens.css', 'utf8'));
  for (const [name, value] of Object.entries(color)) expect(tokens[name], name).toBe(value);
});
