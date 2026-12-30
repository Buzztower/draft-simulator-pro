/** Where to go after signing in. Kept in a cookie, because the emailed link cannot carry it. */
import type { AstroCookies } from 'astro';

const COOKIE = 'dsp-after-sign-in';
const PAGES = /^\/(admin|my-mocks|rooms\/new|room\/[A-Z0-9]{6})$/;

/** Only pages on this list, so a crafted link can never send anyone to another site. */
export function safeNext(value: unknown): string {
  return typeof value === 'string' && PAGES.test(value) ? value : '/admin';
}

export function rememberNext(cookies: AstroCookies, next: string, secure: boolean) {
  cookies.set(COOKIE, next, { path: '/', httpOnly: true, sameSite: 'lax', secure, maxAge: 3600 });
}

export function takeNext(cookies: AstroCookies): string {
  const next = safeNext(cookies.get(COOKIE)?.value);
  cookies.delete(COOKIE, { path: '/' });
  return next;
}
