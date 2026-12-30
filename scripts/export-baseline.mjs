/**
 * Saves the seeded teams, order and board to src/lib/simulator/baseline.json, which the
 * simulator uses until a database is connected, and the order with this season's games to
 * src/lib/order/baseline.json, which the draft order and team pages use. Run against a freshly seeded local Supabase:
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

const [teams, slots, prospects, games] = await Promise.all([
  read('teams?select=code,cap_space_m,needs_json&order=code'),
  read(
    `draft_order_slots?select=overall_pick,round,current_team,original_team,is_compensatory,is_projected,source_note&season=eq.${DRAFT_YEAR}&order=overall_pick`,
  ),
  read(
    `prospects?select=full_name,position,school&draft_year=eq.${DRAFT_YEAR}&is_placeholder=eq.true&order=big_board_rank`,
  ),
  read(
    `seasons_games?select=game_type,home_team,away_team,home_score,away_score&season=eq.${DRAFT_YEAR - 1}&order=game_id`,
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
const order = {
  exportedOn: baseline.exportedOn,
  slots: slots.map((s) => ({
    round: s.round,
    team: s.current_team,
    from: s.original_team,
    comp: s.is_compensatory || undefined,
    projected: s.is_projected || undefined,
    note: s.source_note ?? undefined,
  })),
  /** Type, home, away, home score, away score. Scores are empty until a game is played. */
  games: games.map((g) =>
    [g.game_type, g.home_team, g.away_team, g.home_score, g.away_score].join(':'),
  ),
};
const orderFile = new URL('../src/lib/order/baseline.json', import.meta.url);
const options = await resolveConfig(file.pathname);
const save = async (to, data) =>
  writeFile(to, await format(JSON.stringify(data), { ...options, parser: 'json' }));
await Promise.all([save(file, baseline), save(orderFile, order)]);
console.log(
  `${teams.length} teams, ${slots.length} picks, ${prospects.length} prospects, ${games.length} games`,
);
