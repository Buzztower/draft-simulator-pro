import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Where the emailed sign-in link lands. It only works in the browser that asked for it. */
export const GET: APIRoute = async ({ request, cookies, url, redirect }) => {
  const code = url.searchParams.get('code');
  if (!code || !PUBLIC_SUPABASE_URL) return redirect('/admin?notice=expired', 303);
  const responseHeaders = new Headers();
  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  const response = redirect(error ? '/admin?notice=expired' : '/admin', 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
};
