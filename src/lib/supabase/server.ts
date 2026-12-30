import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { AstroCookies } from 'astro';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SECRET_KEY } from 'astro:env/server';

interface RequestContext {
  request: Request;
  cookies: AstroCookies;
  responseHeaders: Headers;
}

/** Per-request client acting as the signed-in user. RLS applies. */
export function createSupabaseServerClient({ request, cookies, responseHeaders }: RequestContext) {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('Supabase is not configured. See .env.example.');
  }
  return createServerClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () =>
        parseCookieHeader(request.headers.get('Cookie') ?? '').map(({ name, value }) => ({
          name,
          value: value ?? '',
        })),
      setAll: (updates, headers) => {
        for (const { name, value, options } of updates) cookies.set(name, value, options);
        // Refreshed auth cookies must never be stored by a shared cache.
        for (const [name, value] of Object.entries(headers)) responseHeaders.set(name, value);
      },
    },
  });
}

/**
 * Client that BYPASSES RLS. Call only after the route has verified the caller,
 * and never return its raw results to the browser.
 */
export function createSupabaseAdminClient() {
  if (!PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error('Supabase admin access is not configured. See .env.example.');
  }
  return createClient(PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
