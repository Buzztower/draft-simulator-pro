import type { AdminSupabase } from '@/lib/admin/auth';
import { recomputeDraftOrder } from '@/lib/admin/draftOrder';
import { ApiError, expectRow } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { deleteSchema, extraPickSchema } from '@/lib/admin/schemas';

const done = async (supabase: AdminSupabase) => ({ order: await recomputeDraftOrder(supabase) });

/** Adds an extra pick, or edits one when the body has an id. Then rebuilds the order. */
export const POST = adminRoute(extraPickSchema, async ({ supabase }, pick) => {
  const row = {
    season: pick.season,
    round: pick.round,
    position_in_round: pick.positionInRound,
    original_team: pick.originalTeam,
    to_team: pick.toTeam && pick.toTeam !== pick.originalTeam ? pick.toTeam : null,
    kind: pick.kind,
    note: pick.note,
  };
  const table = supabase.from('compensatory_picks');
  const result = await (pick.id ? table.update(row).eq('id', pick.id) : table.insert(row)).select(
    'id',
  );
  if (result.error?.code === '23505') {
    throw new ApiError(
      409,
      `Place ${pick.positionInRound} at the end of round ${pick.round} is taken`,
    );
  }
  expectRow(result);
  return done(supabase);
});

export const DELETE = adminRoute(deleteSchema, async ({ supabase }, { id }) => {
  expectRow(await supabase.from('compensatory_picks').delete().eq('id', id).select('id'));
  return done(supabase);
});
