import { z } from 'zod';
import { ApiError, expectRow, unwrap } from '@/lib/admin/errors';
import { adminRoute } from '@/lib/admin/route';
import { prospectEditSchema } from '@/lib/admin/schemas';
import { DRAFT_YEAR } from '@/lib/draft/year';

export const PATCH = adminRoute(prospectEditSchema, async ({ supabase }, edit, { params }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success) throw new ApiError(404, 'Not found');
  const result = await supabase
    .from('prospects')
    .update({
      // Naming a placeholder turns it into a real prospect.
      ...(edit.fullName !== undefined && { full_name: edit.fullName, is_placeholder: false }),
      ...(edit.position !== undefined && { position: edit.position }),
      ...(edit.school !== undefined && { school: edit.school }),
      ...(edit.blurb !== undefined && { scouting_blurb: edit.blurb }),
      ...(edit.isActive !== undefined && {
        is_active: edit.isActive,
        // Hidden prospects leave the ranking. Restored ones rejoin at the end.
        big_board_rank: null,
        positional_rank: null,
      }),
    })
    .eq('id', id.data)
    .select('id');
  if (result.error?.code === '23505') {
    throw new ApiError(409, 'That player and school are already on the board');
  }
  expectRow(result);
  if (edit.position !== undefined || edit.isActive !== undefined) {
    unwrap(await supabase.rpc('renumber_board', { p_year: DRAFT_YEAR }));
  }
});
