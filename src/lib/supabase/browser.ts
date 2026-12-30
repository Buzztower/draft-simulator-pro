import { createBrowserClient } from '@supabase/ssr';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';

export const hasSupabase = !!PUBLIC_SUPABASE_URL && !!PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Browser client for React islands. RLS applies. Mutations go through /api or RPCs. */
export function createSupabaseBrowserClient() {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('Supabase is not configured. See .env.example.');
  }
  return createBrowserClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/** Opens an anonymous guest session unless someone is already signed in. */
export async function ensureSession(): Promise<void> {
  const { auth } = createSupabaseBrowserClient();
  const { data } = await auth.getSession();
  if (data.session) return;
  const { error } = await auth.signInAnonymously();
  if (error) throw new Error('We could not open a guest session. Wait a minute, then try again.');
}
