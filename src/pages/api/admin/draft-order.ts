import { loadDraftOrder } from '@/lib/admin/draftOrder';
import { adminRoute, noBody } from '@/lib/admin/route';

export const GET = adminRoute(noBody, ({ supabase }) => loadDraftOrder(supabase));
