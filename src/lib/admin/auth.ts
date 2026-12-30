import type { APIContext } from 'astro';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminSupabase = ReturnType<typeof createSupabaseServerClient>;

export type AdminSession =
  | { status: 'signed_out'; configured: boolean }
  | { status: 'forbidden'; email: string | undefined }
  | { status: 'admin'; email: string | undefined; userId: string; supabase: AdminSupabase };

/**
 * Who is asking, checked with Supabase Auth on every call. The returned client acts as
 * that user, so RLS checks is_admin again on each statement.
 */
export async function getAdminSession(
  context: Pick<APIContext, 'request' | 'cookies'>,
  responseHeaders: Headers,
): Promise<AdminSession> {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return { status: 'signed_out', configured: false };
  }
  const { request, cookies } = context;
  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders });
  // getUser verifies the session with the auth server. getSession would trust the cookie.
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { status: 'signed_out', configured: true };

  const { id: userId, email } = data.user;
  const { data: profile, error } = await supabase
    .from('user_profiles')
    .select('is_admin')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the profile: ${error.message}`);
  return profile?.is_admin === true
    ? { status: 'admin', email, userId, supabase }
    : { status: 'forbidden', email };
}
