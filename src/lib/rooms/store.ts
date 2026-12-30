/**
 * The only code that talks to the room functions in the database. Server only: it uses the
 * secret key, so every caller must have checked who is asking.
 */
import { SUPABASE_SECRET_KEY } from 'astro:env/server';
import { ApiError } from '@/lib/admin/errors';
import type { Plan } from '@/lib/entitlements';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { ROOM_CODE, type RoomBoard, type RoomSnapshot } from './types';

export interface StoredRoom extends RoomSnapshot {
  /** Null in the lobby. */
  board: (RoomBoard & { seed: number }) | null;
}

const STATUS: Record<string, number> = { DR404: 404, DR409: 409, DR422: 422 };

/** Calls a database function. Its own refusals become errors that are safe to show. */
export async function call<T = null>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!SUPABASE_SECRET_KEY) throw new ApiError(503, 'Draft rooms are not set up yet.');
  const { data, error } = await createSupabaseAdminClient().rpc(name, args);
  if (!error) return data as T;
  const status = STATUS[error.code];
  if (status) throw new ApiError(status, `${error.message}.`.replace(/\.\.$/, '.'));
  if (error.code === '23505') throw new ApiError(409, 'That was just taken.');
  throw error;
}

export async function loadRoom(code: string): Promise<StoredRoom> {
  const room = ROOM_CODE.test(code)
    ? await call<StoredRoom | null>('load_room', { p_code: code })
    : null;
  if (!room) throw new ApiError(404, 'We could not find that room.');
  return room;
}

/** Null for guests, and for a host who has deleted their account. */
export async function planOf(userId: string | null): Promise<Plan | null> {
  if (!userId) return null;
  const profiles = createSupabaseAdminClient().from('user_profiles');
  const { data, error } = await profiles.select('plan').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data?.plan ?? null;
}

/** Rooms where time ran out, longest wait first. */
export async function expiredRooms(limit: number): Promise<string[]> {
  const { data, error } = await createSupabaseAdminClient()
    .from('rooms')
    .select('code')
    .eq('status', 'active')
    .lt('pick_deadline_at', new Date().toISOString())
    .order('pick_deadline_at')
    .limit(limit);
  if (error) throw error;
  return data.map((room) => room.code);
}
