import { clearRehearsal, loadDraftNight, removePick, savePick } from '@/lib/admin/realDraft';
import { adminRoute, noBody } from '@/lib/admin/route';
import { realPickSchema, removeRealPickSchema } from '@/lib/admin/schemas';

export const GET = adminRoute(noBody, ({ supabase }) => loadDraftNight(supabase));

/** Adds a pick, or replaces the one already at that number. */
export const POST = adminRoute(realPickSchema, ({ supabase }, pick) => savePick(supabase, pick));

export const DELETE = adminRoute(removeRealPickSchema, ({ supabase }, target) =>
  'overall' in target ? removePick(supabase, target.overall) : clearRehearsal(supabase),
);
