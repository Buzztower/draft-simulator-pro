/**
 * What each plan includes. Everything is open to everyone at launch. To make a feature paid,
 * take it out of `free` and check can() on the server, with the plan read from user_profiles.
 * Members cannot change that column: only the server can.
 */
export const FEATURES = ['multi_team_mocks', 'private_rooms', 'seven_rounds', 'no_ads'] as const;
export type Feature = (typeof FEATURES)[number];

export const PLANS = {
  free: FEATURES,
  season_pass: FEATURES,
  pro: FEATURES,
} as const satisfies Record<string, readonly Feature[]>;
export type Plan = keyof typeof PLANS;

/** Guests have no profile row to read, and count as free. */
export const can = (plan: Plan | null | undefined, feature: Feature): boolean =>
  (PLANS[plan ?? 'free'] as readonly Feature[]).includes(feature);
