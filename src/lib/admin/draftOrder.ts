import { DRAFT_YEAR } from '@/lib/draft/year';
import { TEAMS } from '@/lib/draft/teams';
import { buildDraftOrder, type LeagueGame } from '@/lib/engine/draftOrder';
import type { AdminSupabase } from './auth';
import { unwrap } from './errors';
import type { DraftOrderData, ExtraPickRow, TradedPickRow } from './types';

async function loadTrades(supabase: AdminSupabase): Promise<TradedPickRow[]> {
  const rows = unwrap(
    await supabase
      .from('traded_picks_manual')
      .select('id, round, original_team, to_team, conditions_note, announced_date, verified_by')
      .eq('season', DRAFT_YEAR)
      .order('round')
      .order('original_team'),
  );
  return rows.map((row) => ({
    id: row.id,
    round: row.round,
    originalTeam: row.original_team,
    toTeam: row.to_team,
    note: row.conditions_note,
    announcedDate: row.announced_date,
    checked: row.verified_by !== null,
  }));
}

async function loadExtras(supabase: AdminSupabase): Promise<ExtraPickRow[]> {
  const rows = unwrap(
    await supabase
      .from('compensatory_picks')
      .select('id, round, position_in_round, original_team, to_team, kind, note')
      .eq('season', DRAFT_YEAR)
      .order('round')
      .order('position_in_round'),
  );
  return rows.map((row) => ({
    id: row.id,
    round: row.round,
    positionInRound: row.position_in_round,
    originalTeam: row.original_team,
    toTeam: row.to_team,
    kind: row.kind,
    note: row.note,
  }));
}

export async function loadDraftOrder(supabase: AdminSupabase): Promise<DraftOrderData> {
  const [slots, trades, extras] = await Promise.all([
    supabase
      .from('draft_order_slots')
      .select(
        'round, overall_pick, original_team, current_team, is_compensatory, is_projected, source_note',
      )
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
    loadTrades(supabase),
    loadExtras(supabase),
  ]);
  return {
    slots: unwrap(slots).map((row) => ({
      round: row.round,
      overallPick: row.overall_pick,
      originalTeam: row.original_team,
      currentTeam: row.current_team,
      isCompensatory: row.is_compensatory,
      isProjected: row.is_projected,
      sourceNote: row.source_note,
    })),
    trades,
    extras,
  };
}

/** Rebuilds the stored order. Without games there is nothing to rank, so it is left alone. */
export async function recomputeDraftOrder(
  supabase: AdminSupabase,
): Promise<'updated' | 'no_games'> {
  const [games, trades, extras] = await Promise.all([
    supabase
      .from('seasons_games')
      .select('game_type, home_team, away_team, home_score, away_score')
      .eq('season', DRAFT_YEAR - 1)
      .order('game_id'),
    loadTrades(supabase),
    loadExtras(supabase),
  ]);
  const rows = unwrap(games);
  if (rows.length === 0) return 'no_games';
  const slots = buildDraftOrder({
    teams: TEAMS,
    games: rows.map((row): LeagueGame => ({
      gameType: row.game_type,
      home: row.home_team,
      away: row.away_team,
      homeScore: row.home_score,
      awayScore: row.away_score,
    })),
    trades,
    extras,
  });
  unwrap(
    await supabase.rpc('replace_draft_order', {
      p_season: DRAFT_YEAR,
      p_slots: slots.map((slot) => ({
        round: slot.round,
        overall_pick: slot.overallPick,
        original_team: slot.originalTeam,
        current_team: slot.currentTeam,
        is_compensatory: slot.isCompensatory,
        is_projected: slot.isProjected,
        source_note: slot.sourceNote,
      })),
    }),
  );
  return 'updated';
}
