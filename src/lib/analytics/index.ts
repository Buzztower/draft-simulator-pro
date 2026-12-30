import { PUBLIC_PLAUSIBLE_DOMAIN } from 'astro:env/client';
import { eventBody, type AnalyticsEvents, type EventName } from './event';

/**
 * Counts a product event. No script, cookies or identifiers. Does nothing until
 * PUBLIC_PLAUSIBLE_DOMAIN is set, and never gets in the way when it fails.
 */
export function track<N extends EventName>(name: N, props: AnalyticsEvents[N]): void {
  if (!PUBLIC_PLAUSIBLE_DOMAIN) return;
  void fetch('https://plausible.io/api/event', {
    method: 'POST',
    // Plain text avoids a CORS preflight. Plausible reads it as JSON.
    headers: { 'Content-Type': 'text/plain' },
    body: eventBody(PUBLIC_PLAUSIBLE_DOMAIN, location.href, name, props),
    keepalive: true,
  }).catch(() => {});
}
