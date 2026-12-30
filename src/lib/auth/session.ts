import type { APIContext } from 'astro';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface Visitor {
  id: string;
  /** Missing for guests. */
  email: string | undefined;
  isGuest: boolean;
  /** Acts as this visitor, so RLS applies. */
  supabase: ReturnType<typeof createSupabaseServerClient>;
}

export const accountsConfigured = !!PUBLIC_SUPABASE_URL && !!PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Who is asking, checked with the auth server. Null when they have no session. */
export async function getVisitor(
  context: Pick<APIContext, 'request' | 'cookies'>,
  responseHeaders: Headers,
): Promise<Visitor | null> {
  if (!accountsConfigured) return null;
  const { request, cookies } = context;
  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { id, email, is_anonymous: anonymous } = data.user;
  return { id, email: email || undefined, isGuest: !!anonymous, supabase };
}
