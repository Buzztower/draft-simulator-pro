/** Loads what a draft needs. Server only. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { unwrap } from '@/lib/admin/errors';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { TEAMS } from '@/lib/draft/teams';
import { loadBaseline, toSlots } from './baseline';
import type { SimProspect, SimulatorData } from './types';

const filled = <T extends object>(value: T | null) =>
  value && Object.keys(value).length > 0 ? value : undefined;

/**
 * Reads the public tables as an anonymous visitor. Falls back to the bundled starter data
 * when there is no database, or when it has not been seeded. A database error is not
 * hidden: it throws.
 */
export async function loadSimulatorData(): Promise<SimulatorData> {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) return loadBaseline();
  const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [teams, slots, prospects] = await Promise.all([
    supabase.from('teams').select('code, cap_space_m, needs_json').order('code'),
    supabase
      .from('draft_order_slots')
      .select('round, current_team')
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
    supabase
      .from('prospects')
      .select(
        'id, full_name, position, school, big_board_rank, positional_rank, height_in, weight_lb, forty_yd, combine_json, college_stats_json, scouting_blurb, is_placeholder',
      )
      .eq('draft_year', DRAFT_YEAR)
      .not('big_board_rank', 'is', null)
      .order('big_board_rank')
      .limit(500),
  ]).then((results) => [unwrap(results[0]), unwrap(results[1]), unwrap(results[2])] as const);

  if (teams.length < TEAMS.length || slots.length === 0 || prospects.length < slots.length) {
    console.warn('The database is missing teams, picks or prospects. Using bundled data.');
    return loadBaseline();
  }
  return {
    source: 'database',
    teams: teams.map((t) => ({ code: t.code, capSpaceM: t.cap_space_m, needs: t.needs_json })),
    slots: toSlots(slots.map((s) => ({ round: s.round, team: s.current_team }))),
    prospects: prospects.map((p): SimProspect => ({
      id: p.id,
      rank: p.big_board_rank,
      name: p.full_name,
      position: p.position,
      school: p.school,
      positionRank: p.positional_rank,
      // Undefined values are dropped on the way to the browser, which keeps the page small.
      heightIn: p.height_in ?? undefined,
      weightLb: p.weight_lb ?? undefined,
      forty: p.forty_yd ?? undefined,
      combine: filled(p.combine_json),
      stats: filled(p.college_stats_json),
      blurb: p.scouting_blurb ?? undefined,
      placeholder: p.is_placeholder || undefined,
    })),
  };
}
