/** Entering the real draft, and checking it against the copy of nflverse the pipeline keeps. */
import { findPlayer, samePick } from '@/lib/draft/players';
import { DRAFT_STARTS_AT, DRAFT_YEAR } from '@/lib/draft/year';
import type { AdminSupabase } from './auth';
import { ApiError, expectRow, unwrap } from './errors';
import { comparePicks } from './reconcile';
import type { RealPickInput } from './schemas';
import type {
  BoardPlayer,
  Comparison,
  DraftNightData,
  NflversePickRow,
  RealPickRow,
} from './types';

async function loadPicks(supabase: AdminSupabase): Promise<RealPickRow[]> {
  const rows = unwrap(
    await supabase
      .from('real_draft_picks')
      .select(
        'overall:overall_pick, round, team:team_code, name:player_name, position, school, prospectId:prospect_id, source',
      )
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
  );
  return rows as RealPickRow[];
}

/** Hidden players are included: someone left off the public board can still be drafted. */
async function loadPlayers(supabase: AdminSupabase): Promise<BoardPlayer[]> {
  const rows = unwrap(
    await supabase
      .from('prospects')
      .select('id, name:full_name, position, school, rank:big_board_rank')
      .eq('draft_year', DRAFT_YEAR)
      .order('big_board_rank', { nullsFirst: false })
      .order('full_name'),
  );
  return rows as BoardPlayer[];
}

export async function loadDraftNight(supabase: AdminSupabase): Promise<DraftNightData> {
  const [picks, board, slots] = await Promise.all([
    loadPicks(supabase),
    loadPlayers(supabase),
    supabase
      .from('draft_order_slots')
      .select('overall:overall_pick, round, team:current_team, is_compensatory')
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
  ]);
  const order = unwrap(slots);
  return {
    picks,
    board,
    slots: order.map(({ overall, round, team }) => ({ overall, round, team })),
    orderIsFinal: order.some((slot) => slot.is_compensatory),
  };
}

const toRow = (pick: Omit<RealPickRow, 'source'>) => ({
  season: DRAFT_YEAR,
  overall_pick: pick.overall,
  round: pick.round,
  team_code: pick.team,
  player_name: pick.name,
  position: pick.position,
  school: pick.school,
  prospect_id: pick.prospectId,
});

/** Turns the one conflict an admin can cause into words. */
function checkSaved({ error }: { error: { code?: string } | null }) {
  if (error?.code === '23505') {
    throw new ApiError(409, 'That player is already entered at another pick');
  }
  if (error) throw error;
}

/** Adds a pick, or replaces the one already entered at that number. */
export async function savePick(
  supabase: AdminSupabase,
  { prospectId, player, ...slot }: RealPickInput,
): Promise<RealPickRow> {
  let chosen: Pick<RealPickRow, 'name' | 'position' | 'school'>;
  if (prospectId) {
    const { data, error } = await supabase
      .from('prospects')
      .select('name:full_name, position, school')
      .eq('id', prospectId)
      .eq('draft_year', DRAFT_YEAR)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new ApiError(404, 'That player is no longer on the board. Reload the page.');
    chosen = data;
  } else {
    chosen = player!;
  }
  const pick = { ...slot, ...chosen, prospectId: prospectId ?? null };
  checkSaved(
    await supabase.from('real_draft_picks').upsert(
      // A pick that was confirmed and then changed by hand is no longer nflverse's.
      { ...toRow(pick), source: 'manual', nflverse_gsis_id: null, pfr_player_id: null },
      { onConflict: 'season,overall_pick' },
    ),
  );
  return { ...pick, source: 'manual' };
}

export async function removePick(supabase: AdminSupabase, overall: number) {
  expectRow(
    await supabase
      .from('real_draft_picks')
      .delete()
      .eq('season', DRAFT_YEAR)
      .eq('overall_pick', overall)
      .select('id'),
  );
}

/** For clearing a rehearsal. Refused from the moment the picks could be real. */
export async function clearRehearsal(supabase: AdminSupabase) {
  if (Date.now() >= Date.parse(DRAFT_STARTS_AT)) {
    throw new ApiError(409, 'The draft has started, so picks can only be removed one at a time');
  }
  const { error } = await supabase.from('real_draft_picks').delete().eq('season', DRAFT_YEAR);
  if (error) throw error;
}

const NFLVERSE_COLUMNS =
  'overall:overall_pick, round, team:team_code, name:player_name, position, school, gsis_id, pfr_player_id, synced_at';

async function loadNflverse(supabase: AdminSupabase) {
  const rows = unwrap(
    await supabase
      .from('nflverse_draft_picks')
      .select(NFLVERSE_COLUMNS)
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
  );
  return rows as (NflversePickRow & {
    gsis_id: string | null;
    pfr_player_id: string | null;
    synced_at: string;
  })[];
}

export async function compareWithNflverse(supabase: AdminSupabase): Promise<Comparison> {
  const [ours, theirs] = await Promise.all([loadPicks(supabase), loadNflverse(supabase)]);
  const syncedAt =
    theirs
      .map((pick) => pick.synced_at)
      .sort()
      .at(-1) ?? null;
  // With nothing to compare, every pick would show up as a difference.
  if (!syncedAt) return { syncedAt, matching: [], confirmed: 0, differences: [] };
  const plain = theirs.map(({ overall, round, team, name, position, school }) => ({
    overall,
    round,
    team,
    name,
    position,
    school,
  }));
  return { syncedAt, ...comparePicks(ours, plain) };
}

/** Takes nflverse's word for these picks, in one statement so two players can swap places. */
export async function takeNflverse(supabase: AdminSupabase, overalls: readonly number[]) {
  const [ours, theirs, board] = await Promise.all([
    loadPicks(supabase),
    loadNflverse(supabase),
    loadPlayers(supabase),
  ]);
  const wanted = theirs.filter((pick) => overalls.includes(pick.overall));
  if (wanted.length < overalls.length) {
    throw new ApiError(409, 'nflverse no longer lists one of those picks. Check again.');
  }
  const rows = wanted.map((pick) => {
    const mine = ours.find((row) => row.overall === pick.overall);
    // For the same player, our name and position stay: they are what rooms were drafted with.
    const keep = mine && samePick(mine, pick) ? mine : null;
    const known = keep?.prospectId ? null : findPlayer(board, pick);
    return {
      ...toRow({
        overall: pick.overall,
        round: pick.round,
        team: pick.team,
        name: keep?.name ?? known?.name ?? pick.name,
        position: known?.position ?? keep?.position ?? pick.position,
        school: keep?.school ?? known?.school ?? pick.school,
        prospectId: keep?.prospectId ?? known?.id ?? null,
      }),
      source: 'nflverse',
      nflverse_gsis_id: pick.gsis_id,
      pfr_player_id: pick.pfr_player_id,
    };
  });
  checkSaved(
    await supabase.from('real_draft_picks').upsert(rows, { onConflict: 'season,overall_pick' }),
  );
}
