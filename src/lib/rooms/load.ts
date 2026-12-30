/** Reads for the room pages, made as the visitor so RLS decides what they can see. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { unwrap } from '@/lib/admin/errors';
import { accountsConfigured, type Visitor } from '@/lib/auth/session';
import type { RoomBoard, RoomInvite, RoomSnapshot } from './types';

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
  const supabase = createClient(PUBLIC_SUPABASE_URL!, PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return unwrap(await supabase.rpc('get_room_invite', { p_code: code }));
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
