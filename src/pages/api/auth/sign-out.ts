import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { safeNext } from '@/lib/auth/next';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData().catch(() => null);
  if (PUBLIC_SUPABASE_URL) {
    const responseHeaders = new Headers();
    const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
    await supabase.auth.signOut({ scope: 'local' });
  }
  return redirect(safeNext(form?.get('next')), 303);
};
