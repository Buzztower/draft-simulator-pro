/**
 * Saves the seeded teams, order and board to src/lib/simulator/baseline.json, which the
 * simulator uses until a database is connected. Run against a freshly seeded local Supabase:
 *   set -a; eval "$(npm run -s supabase:env)"; set +a; node scripts/export-baseline.mjs
 */
import { writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';

const DRAFT_YEAR = 2027;
const { PUBLIC_SUPABASE_URL: url, PUBLIC_SUPABASE_PUBLISHABLE_KEY: apikey } = process.env;
const file = new URL('../src/lib/simulator/baseline.json', import.meta.url);

const read = async (query) => {
  const response = await fetch(`${url}/rest/v1/${query}`, { headers: { apikey } });
  if (!response.ok) throw new Error(`${query}: HTTP ${response.status}`);
  return response.json();
};

const [teams, slots, prospects] = await Promise.all([
  read('teams?select=code,cap_space_m,needs_json&order=code'),
  read(
    `draft_order_slots?select=overall_pick,round,current_team&season=eq.${DRAFT_YEAR}&order=overall_pick`,
  ),
  read(
    `prospects?select=full_name,position,school&draft_year=eq.${DRAFT_YEAR}&is_placeholder=eq.true&order=big_board_rank`,
  ),
]);
const baseline = {
  exportedOn: new Date().toISOString().slice(0, 10),
  teams: teams.map((t) => ({ code: t.code, capSpaceM: t.cap_space_m, needs: t.needs_json })),
  /** One row per pick, in order: round and owner. */
  slots: slots.map((s) => `${s.round}:${s.current_team}`),
  /** In board order. */
  prospects: prospects.map((p) => `${p.position}|${p.full_name}|${p.school}`),
};
const options = await resolveConfig(file.pathname);
await writeFile(file, await format(JSON.stringify(baseline), { ...options, parser: 'json' }));
console.log(`${teams.length} teams, ${slots.length} picks, ${prospects.length} prospects`);
