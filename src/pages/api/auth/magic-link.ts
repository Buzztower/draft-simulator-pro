import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Plain form post from the admin sign-in page. Astro rejects posts from other origins. */
export const POST: APIRoute = async ({ request, cookies, url, redirect }) => {
  const form = await request.formData().catch(() => null);
  const email = z.email().max(254).safeParse(form?.get('email'));
  if (!email.success) return redirect('/admin?notice=email', 303);
  if (!PUBLIC_SUPABASE_URL) return redirect('/admin', 303);

  const supabase = createSupabaseServerClient({ request, cookies, responseHeaders: new Headers() });
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: `${url.origin}/auth/callback` },
  });
  if (error) console.error('Magic link failed', error.code, error.status);
  return redirect(`/admin?notice=${error ? 'failed' : 'sent'}`, 303);
};
