/**
 * What each plan gets. ENABLE_PRO_GATES is off at launch, so everyone gets everything, and these
 * limits only apply once it is on. Check them on the server, with the plan read from
 * user_profiles: members cannot change that column, only the server can.
 */
export interface Entitlements {
  /** Trades with CPU teams in one solo mock. */
  cpuTradesPerMock: number;
  /** People in one draft room, the host included. */
  roomMembers: number;
  customBoards: boolean;
  adFree: boolean;
}

/** The database refuses a 41st person whatever the plan. */
export const MOST_ROOM_MEMBERS = 40;

const PRO: Entitlements = {
  cpuTradesPerMock: Infinity,
  roomMembers: MOST_ROOM_MEMBERS,
  customBoards: true,
  adFree: true,
};

export const PLANS = {
  free: { cpuTradesPerMock: 3, roomMembers: 8, customBoards: false, adFree: false },
  season_pass: PRO,
  pro: PRO,
} as const satisfies Record<string, Entitlements>;
export type Plan = keyof typeof PLANS;

/** Guests have no profile row to read, and count as free. */
export const entitlementsFor = (
  plan: Plan | null | undefined,
  gatesOn: boolean,
): Readonly<Entitlements> => (gatesOn ? PLANS[plan ?? 'free'] : PRO);
