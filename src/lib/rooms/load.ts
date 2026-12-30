/** Reads for the room pages, made as the visitor so RLS decides what they can see. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { unwrap } from '@/lib/admin/errors';
import { accountsConfigured, type Visitor } from '@/lib/auth/session';
import { DRAFT_STARTS_AT, DRAFT_YEAR } from '@/lib/draft/year';
import { isLate, type RealPickRecord, type ScorableRoom } from './scores';
import type { RoomBoard, RoomInvite, RoomSnapshot } from './types';

const anonymous = () =>
  createClient(PUBLIC_SUPABASE_URL!, PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Null when the visitor is not in the room. */
export async function openRoom(
  visitor: Visitor | null,
  code: string,
): Promise<RoomSnapshot | null> {
  if (!visitor) return null;
  return unwrap(await visitor.supabase.rpc('get_room', { p_code: code }));
}

export async function openBoard(visitor: Visitor, roomId: string): Promise<RoomBoard> {
  const board = unwrap(
    await visitor.supabase
      .from('room_boards')
      .select('slots:slots_json, prospects:prospects_json, teams:teams_json')
      .eq('room_id', roomId)
      .single(),
  );
  return board as unknown as RoomBoard;
}

/** What someone with the link can see before they join. */
export async function readInvite(code: string): Promise<RoomInvite | null> {
  if (!accountsConfigured) return null;
  return unwrap(await anonymous().rpc('get_room_invite', { p_code: code }));
}

/** The real draft as entered so far. Never cached, so a leaderboard is right the moment a pick is in. */
export async function loadRealPicks(): Promise<RealPickRecord[]> {
  if (!accountsConfigured) return [];
  const rows = unwrap(
    await anonymous()
      .from('real_draft_picks')
      .select(
        'overall:overall_pick, round, team:team_code, name:player_name, position, school, prospectId:prospect_id',
      )
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
  );
  return rows as RealPickRecord[];
}

export async function realDraftStarted(): Promise<boolean> {
  if (!accountsConfigured) return false;
  const { data, error } = await anonymous()
    .from('real_draft_picks')
    .select('id')
    .eq('season', DRAFT_YEAR)
    .limit(1);
  if (error) throw error;
  return data.length > 0;
}

/** Picks a room made too late to count. */
export async function latePicks(visitor: Visitor, roomId: string): Promise<Set<number>> {
  const rows = unwrap(
    await visitor.supabase
      .from('room_picks')
      .select('overall_pick')
      .eq('room_id', roomId)
      .gte('created_at', DRAFT_STARTS_AT),
  );
  return new Set(rows.map((row) => row.overall_pick as number));
}

export interface FinishedRoom {
  name: string;
  room: ScorableRoom<{ name: string }>;
  board: RoomBoard;
  late: Set<number>;
}

/** What a finished room shows to anyone with its code. Null while it is still drafting. */
export async function readFinishedRoom(code: string): Promise<FinishedRoom | null> {
  if (!accountsConfigured) return null;
  const data = unwrap(await anonymous().rpc('get_finished_room', { p_code: code }));
  if (!data) return null;
  const { name, board, ...room } = data;
  const picks = room.picks as { overall: number; at: string }[];
  return {
    name,
    room,
    board,
    late: new Set(picks.filter((pick) => isLate(pick.at)).map((pick) => pick.overall)),
  };
}

/** The name this person used last time. */
export async function savedName(visitor: Visitor | null): Promise<string> {
  if (!visitor) return '';
  const { data } = await visitor.supabase
    .from('user_profiles')
    .select('display_name')
    .eq('id', visitor.id)
    .maybeSingle();
  return data?.display_name ?? '';
}
