/** The Worker: Astro answers requests, and a cron trigger keeps draft rooms moving. */
import { handle } from '@astrojs/cloudflare/handler';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SECRET_KEY } from 'astro:env/server';
import { sweepExpiredRooms } from '@/lib/rooms/actions';

export default {
  fetch: handle,
  async scheduled() {
    if (!PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY) return;
    const result = await sweepExpiredRooms();
    if (result.found > 0) console.log('Auto-pick sweep', result);
  },
};
