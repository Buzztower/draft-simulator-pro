/** Draft settings travel in the URL. This half runs in the browser; reading is in readSettings. */
import type { MockSettings } from './types';

export function settingsQuery(settings: Omit<MockSettings, 'seed'> & { seed?: number }): string {
  const query = new URLSearchParams({
    teams: settings.teams.join(','),
    rounds: String(settings.rounds),
    chaos: settings.chaos,
    speed: settings.speed,
  });
  for (const team of settings.teams) {
    for (const [position, level] of Object.entries(settings.needs[team] ?? {})) {
      query.append('need', `${team}:${position}:${level}`);
    }
    const cap = settings.cap[team];
    if (cap !== undefined) query.append('cap', `${team}:${cap}`);
  }
  if (settings.seed !== undefined) query.set('seed', String(settings.seed));
  return query.toString();
}
