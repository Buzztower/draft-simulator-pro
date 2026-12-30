import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import type { BrowserContext, Page } from '@playwright/test';

/** Set by `npm run supabase:env`. Tests that change data only ever run against a local one. */
const url = process.env.PUBLIC_SUPABASE_URL;
const publishableKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
export const mailUrl = process.env.E2E_MAIL_URL;
export const local = !!url && /127\.0\.0\.1|localhost/.test(url) && !!publishableKey && !!secretKey;

export const service = () => createClient(url!, secretKey!, { auth: { persistSession: false } });

/** Makes a fresh account and puts its session cookies in the browser. Returns its id. */
export async function signIn(context: BrowserContext, baseURL: string, isAdmin = false) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await service().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  if (isAdmin) {
    const update = service().from('user_profiles').update({ is_admin: true });
    const { error: failed } = await update.eq('id', data.user.id);
    if (failed) throw failed;
  }
  const cookies: { name: string; value: string }[] = [];
  const client = createServerClient(url!, publishableKey!, {
    cookies: { getAll: () => [], setAll: (all) => void cookies.push(...all) },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL })));
  return data.user.id;
}

/** The link in the newest email to an address. */
export async function emailedLink(page: Page, email: string): Promise<string> {
  const search = await page.request.get(`${mailUrl}/api/v1/search?query=to:${email}`);
  const [{ ID }] = (await search.json()).messages;
  const mail = await (await page.request.get(`${mailUrl}/api/v1/message/${ID}`)).json();
  return /https?:\/\/\S+verify\S+/.exec(mail.Text)![0].replace(/[)\]]$/, '');
}

/** Clicks before the island loads are lost, which shows up when the machine is busy. */
export const hydrated = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
