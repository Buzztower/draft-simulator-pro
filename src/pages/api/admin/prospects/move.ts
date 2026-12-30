import { unwrap } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { prospectMoveSchema } from '@/lib/admin/schemas';

export const POST = adminRoute(prospectMoveSchema, async ({ supabase }, { id, rank }) => {
  unwrap(await supabase.rpc('move_prospect', { p_id: id, p_rank: rank }));
});
