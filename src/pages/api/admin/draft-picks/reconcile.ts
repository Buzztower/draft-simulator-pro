import { compareWithNflverse, takeNflverse } from '@/lib/admin/realDraft';
import { adminRoute, noBody } from '@/lib/admin/route';
import { useNflverseSchema } from '@/lib/admin/schemas';

/** What differs. Changes nothing. */
export const GET = adminRoute(noBody, ({ supabase }) => compareWithNflverse(supabase));

/** Takes nflverse's version of the listed picks, and answers with what still differs. */
export const POST = adminRoute(useNflverseSchema, async ({ supabase }, { overalls }) => {
  await takeNflverse(supabase, overalls);
  return compareWithNflverse(supabase);
});
