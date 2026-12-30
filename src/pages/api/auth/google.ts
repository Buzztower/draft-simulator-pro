import type { APIRoute } from 'astro';
import { PUBLIC_GOOGLE_SIGN_IN } from 'astro:env/client';
import { rememberNext, safeNext } from '@/lib/auth/next';
import { accountsConfigured, getVisitor } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Sends the browser to Google. A guest keeps their account and has Google added to it. */
export const POST: APIRoute = async ({ request, cookies, url, redirect }) => {
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get('next'));
  if (!accountsConfigured || !PUBLIC_GOOGLE_SIGN_IN) return redirect(next, 303);
  rememberNext(cookies, next, url.protocol === 'https:');

  const visitor = await getVisitor({ request, cookies }, new Headers());
  const { auth } =
    visitor?.supabase ??
    createSupabaseServerClient({ request, cookies, responseHeaders: new Headers() });
  const options = { redirectTo: `${url.origin}/auth/callback` };
  const { data, error } =
    visitor?.isGuest && form?.get('switch') !== 'yes'
      ? await auth.linkIdentity({ provider: 'google', options })
      : await auth.signInWithOAuth({ provider: 'google', options });
  if (error || !data.url) {
    console.error('Google sign-in failed', error?.code, error?.status);
    return redirect(`${next}?notice=failed`, 303);
  }
  return redirect(data.url, 303);
};
