import { DRAFT_YEAR } from '@/lib/draft/year';
import type { AdminSupabase } from './auth';
import { unwrap } from './errors';
import { NEED_POSITIONS, type ProspectRow, type TeamBaselineRow } from './types';

/** The whole board, hidden prospects last. */
export async function loadBoard(supabase: AdminSupabase): Promise<ProspectRow[]> {
  const rows = unwrap(
    await supabase
      .from('prospects')
      .select(
        'id, big_board_rank, positional_rank, full_name, position, school, scouting_blurb, is_active, is_placeholder',
      )
      .eq('draft_year', DRAFT_YEAR)
      .order('is_active', { ascending: false })
      .order('big_board_rank', { nullsFirst: false })
      .order('full_name'),
  );
  return rows.map((row) => ({
    id: row.id,
    rank: row.big_board_rank,
    positionalRank: row.positional_rank,
    fullName: row.full_name,
    position: row.position,
    school: row.school,
    blurb: row.scouting_blurb,
    isActive: row.is_active,
    isPlaceholder: row.is_placeholder,
  }));
}

export async function loadTeams(supabase: AdminSupabase): Promise<TeamBaselineRow[]> {
  const rows = unwrap(
    await supabase.from('teams').select('code, cap_space_m, needs_json').order('code'),
  );
  return rows.map((row) => ({
    code: row.code,
    capSpaceM: row.cap_space_m,
    needs: Object.fromEntries(
      NEED_POSITIONS.filter((p) => p in row.needs_json).map((p) => [p, row.needs_json[p]]),
    ),
  }));
}
