import type { AdminSupabase } from '@/lib/admin/auth';
import { recomputeDraftOrder } from '@/lib/admin/draftOrder';
import { ApiError, expectRow } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { deleteSchema, tradedPickSchema } from '@/lib/admin/schemas';

const done = async (supabase: AdminSupabase) => ({ order: await recomputeDraftOrder(supabase) });

/** Adds a traded pick, or edits one when the body has an id. Then rebuilds the order. */
export const POST = adminRoute(tradedPickSchema, async ({ supabase, userId }, pick) => {
  const row = {
    season: pick.season,
    round: pick.round,
    original_team: pick.originalTeam,
    to_team: pick.toTeam,
    conditions_note: pick.note,
    announced_date: pick.announcedDate ?? null,
    verified_by: userId,
  };
  const table = supabase.from('traded_picks_manual');
  const result = await (pick.id ? table.update(row).eq('id', pick.id) : table.insert(row)).select(
    'id',
  );
  if (result.error?.code === '23505') {
    throw new ApiError(409, `${pick.originalTeam}'s round ${pick.round} pick is already listed`);
  }
  expectRow(result);
  return done(supabase);
});

export const DELETE = adminRoute(deleteSchema, async ({ supabase }, { id }) => {
  expectRow(await supabase.from('traded_picks_manual').delete().eq('id', id).select('id'));
  return done(supabase);
});
