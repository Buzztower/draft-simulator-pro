import { expectRow } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { teamBaselineSchema } from '@/lib/admin/schemas';

export const PATCH = adminRoute(teamBaselineSchema, async ({ supabase }, edit, { params }) => {
  const values = {
    ...(edit.capSpaceM !== undefined && { cap_space_m: edit.capSpaceM }),
    ...(edit.needs && { needs_json: edit.needs }),
  };
  expectRow(await supabase.from('teams').update(values).eq('code', params.code).select('code'));
});
