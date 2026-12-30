import type { APIContext } from 'astro';
import { PUBLIC_SITE_URL } from 'astro:env/client';
import type { ReactNode } from 'react';

/** A day in browsers, a week at the edge. A saved mock never changes, only the card's design does. */
const CACHE_CONTROL = 'public, max-age=86400, s-maxage=604800';

/**
 * Serves a card from Cloudflare's cache, drawing it only the first time. The key leaves out
 * the query string, so nobody can force a redraw by changing it. The Cache API does nothing on
 * workers.dev, only on a custom domain.
 */
export async function cardResponse(
  { url, locals }: Pick<APIContext, 'url' | 'locals'>,
  load: () => Promise<ReactNode | null>,
  {
    cacheControl = CACHE_CONTROL,
    /** For a card that changes: what it says now. Never taken from the request. */
    version = '',
  } = {},
): Promise<Response> {
  const cache = (caches as unknown as { default: Cache }).default;
  const key = new URL(`${url.pathname}?${version}`, PUBLIC_SITE_URL).href;
  const cached = await cache.match(key);
  if (cached) return cached;

  const card = await load();
  if (!card) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  // Loaded here so a cache hit or a 404 never pays for the renderer.
  const { renderCard } = await import('./render');
  const response = new Response(await renderCard(card), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl },
  });
  locals.cfContext.waitUntil(cache.put(key, response.clone()));
  return response;
}
