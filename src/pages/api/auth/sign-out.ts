import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  if (PUBLIC_SUPABASE_URL) {
    const responseHeaders = new Headers();
    const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
    await supabase.auth.signOut({ scope: 'local' });
  }
  return redirect('/admin', 303);
};
