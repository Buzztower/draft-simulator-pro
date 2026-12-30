import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { takeNext } from '@/lib/auth/next';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Where emailed links and Google land. A link only works in the browser that asked for it. */
export const GET: APIRoute = async ({ request, cookies, url, redirect }) => {
  const next = takeNext(cookies);
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error_code') === 'identity_already_exists') {
    return redirect(`${next}?notice=exists`, 303);
  }
  if (!code || !PUBLIC_SUPABASE_URL) return redirect(`${next}?notice=expired`, 303);
  const responseHeaders = new Headers();
  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  const response = redirect(error ? `${next}?notice=expired` : next, 303);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
};
