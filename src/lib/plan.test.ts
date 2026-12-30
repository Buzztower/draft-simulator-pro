import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { can, FEATURES, PLANS, type Plan } from './plan';

it('keeps everything unlocked for launch', () => {
  for (const plan of [...(Object.keys(PLANS) as Plan[]), null]) {
    for (const feature of FEATURES) expect(can(plan, feature), `${plan} ${feature}`).toBe(true);
  }
});

it('knows the same plans as the database', () => {
  const schema = readFileSync('supabase/migrations/0001_initial_schema.sql', 'utf8');
  const [, plans] = /plan in \(([^)]+)\)/.exec(schema)!;
  expect(plans!.replaceAll("'", '').split(', ').sort()).toEqual(Object.keys(PLANS).sort());
});
