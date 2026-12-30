import type { APIRoute } from 'astro';
import { z } from 'zod';
import { rememberNext, safeNext } from '@/lib/auth/next';
import { accountsConfigured, getVisitor } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Plain form post from the sign-in forms. Astro rejects posts from other origins.
 *
 * A guest who enters an email keeps the same account, with its mocks and rooms, and the email
 * is added to it. When that email already has an account of its own, they are asked first,
 * because signing in to it leaves the guest's drafts behind.
 */
export const POST: APIRoute = async ({ request, cookies, url, redirect }) => {
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get('next'));
  const email = z.email().max(254).safeParse(form?.get('email'));
  if (!email.success) return redirect(`${next}?notice=email`, 303);
  if (!accountsConfigured) return redirect(next, 303);

  rememberNext(cookies, next, url.protocol === 'https:');
  const emailRedirectTo = `${url.origin}/auth/callback`;
  const visitor = await getVisitor({ request, cookies }, new Headers());
  if (visitor?.isGuest && next !== '/admin' && form?.get('switch') !== 'yes') {
    const { data, error } = await visitor.supabase.auth.updateUser(
      { email: email.data },
      { emailRedirectTo },
    );
    // Only when the project does not ask people to confirm their email.
    if (data.user?.email === email.data) return redirect(next, 303);
    if (error?.code === 'email_exists') return redirect(`${next}?notice=exists`, 303);
    if (error) console.error('Adding an email failed', error.code, error.status);
    return redirect(`${next}?notice=${error ? 'failed' : 'sent'}`, 303);
  }

  const supabase =
    visitor?.supabase ??
    createSupabaseServerClient({ request, cookies, responseHeaders: new Headers() });
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo },
  });
  if (error) console.error('Magic link failed', error.code, error.status);
  return redirect(`${next}?notice=${error ? 'failed' : 'sent'}`, 303);
};
