/** Product events, kept apart from sending them so this half can be unit tested. */
export interface AnalyticsEvents {
  mock_started: { teams: number; rounds: number };
  trade_completed: { source: 'offer' | 'proposal' };
  mock_completed: { rounds: number; grade: string };
  room_created: { mode: string; rounds: number };
  room_joined: { mode: string };
  room_shared: { method: 'link' | 'image' };
  mock_shared: { method: 'link' | 'x' | 'reddit' };
}
export type EventName = keyof AnalyticsEvents;

/**
 * The page an event is filed under. Query strings hold draft settings, and the address of a
 * mock or a draft room is a private link, so none of those are sent.
 */
export function eventUrl(href: string): string {
  const { origin, pathname } = new URL(href);
  return origin + pathname.replace(/^\/(mock|room)\/.*/, '/$1');
}

/** The body Plausible's events API expects. */
export function eventBody<N extends EventName>(
  domain: string,
  href: string,
  name: N,
  props: AnalyticsEvents[N],
): string {
  // Plausible drops property values that are not strings.
  const text = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, String(v)]));
  return JSON.stringify({ name, domain, url: eventUrl(href), props: text });
}
