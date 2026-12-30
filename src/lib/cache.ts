/** Edge caching for pages that are the same for everyone. */
import type { AstroGlobal } from 'astro';

/** Pages built from the draft order and board, which admins and the pipeline change. */
export const MINUTES = { maxAge: 300, swr: 3600 };
/** Pages that only change with a deploy, which starts a fresh cache anyway. */
export const HOURS = { maxAge: 3600, swr: 86_400 };

/**
 * Call it after the page's data has loaded, so an error is never stored. While a copy is being
 * refreshed the old one is served, which keeps a traffic spike off the database.
 */
export function cachePage(
  { cache, response }: Pick<AstroGlobal, 'cache' | 'response'>,
  options: typeof MINUTES,
): void {
  cache.set(options);
  response.headers.set('Cache-Control', `public, max-age=${options.maxAge}`);
}
