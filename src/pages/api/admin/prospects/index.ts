import { loadBoard } from '@/lib/admin/board';
import { adminRoute, noBody } from '@/lib/admin/route';

export const GET = adminRoute(noBody, async ({ supabase }) => ({
  prospects: await loadBoard(supabase),
}));
