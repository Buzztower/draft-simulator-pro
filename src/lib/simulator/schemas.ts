/** Validation for everything that reaches the server. Never import this from an island. */
import { z } from 'zod';
import { NEED_POSITIONS } from '@/lib/draft/needs';
import { TEAMS } from '@/lib/draft/teams';
import { FUTURE_ROUNDS, FUTURE_YEARS, MAX_ASSETS_PER_SIDE } from '@/lib/engine/mockDraft';
import { CHAOS_LEVELS, SPEEDS, type MockSettings } from './types';

export const teamCode = z.enum(TEAMS.map((team) => team.code));
const round = z.int().min(1).max(7);

export const settingsSchema = z.strictObject({
  teams: z
    .array(teamCode)
    .min(1, 'Choose at least one team')
    .max(TEAMS.length)
    .refine((teams) => new Set(teams).size === teams.length, 'Each team can be chosen once'),
  rounds: round,
  chaos: z.enum(CHAOS_LEVELS),
  speed: z.enum(SPEEDS),
  seed: z.int().min(0).max(0xffffffff),
  needs: z.partialRecord(teamCode, z.partialRecord(z.enum(NEED_POSITIONS), z.int().min(1).max(5))),
  cap: z.partialRecord(teamCode, z.number().min(-500).max(500)),
}) satisfies z.ZodType<MockSettings>;

const DEFAULTS = { rounds: 3, chaos: 'balanced', speed: 'normal' };

/** Settings from a URL, or null when they do not add up to a draft. A missing seed is 0. */
export function readSettings(query: URLSearchParams): MockSettings | null {
  const needs: Record<string, Record<string, number>> = {};
  for (const entry of query.getAll('need')) {
    const [team = '', position = '', level] = entry.split(':');
    (needs[team] ??= {})[position] = Number(level);
  }
  const result = settingsSchema.safeParse({
    teams: query.get('teams')?.split(',') ?? [],
    rounds: Number(query.get('rounds') ?? DEFAULTS.rounds),
    chaos: query.get('chaos') ?? DEFAULTS.chaos,
    speed: query.get('speed') ?? DEFAULTS.speed,
    seed: Number(query.get('seed') ?? 0),
    needs,
    cap: Object.fromEntries(
      query.getAll('cap').map((entry) => {
        const [team, amount] = entry.split(':');
        return [team, Number(amount)];
      }),
    ),
  });
  return result.success ? result.data : null;
}

const asset = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('current'), overall: z.int().min(1).max(300) }),
  z.strictObject({
    kind: z.literal('future'),
    yearsAway: z.int().min(1).max(FUTURE_YEARS.length),
    round: z.int().min(1).max(FUTURE_ROUNDS.length),
    originalTeam: teamCode,
  }),
]);
/** One side of a trade. */
export const tradeSide = z.array(asset).min(1).max(MAX_ASSETS_PER_SIDE);

/** A finished draft as the browser sends it. The server works out the grade itself. */
export const saveMockSchema = z.strictObject({
  settings: settingsSchema,
  /** The order the draft started from, because the live order can change while someone plays. */
  slots: z
    .array(z.strictObject({ round, team: teamCode }))
    .min(1)
    .max(300)
    .refine(
      (slots) => slots.every((slot, i) => slot.round >= (slots[i - 1]?.round ?? 1)),
      'Picks are out of order',
    ),
  /** Prospect ids in the order they were picked. */
  picks: z.array(z.string().min(1).max(40)).min(1).max(300),
  trades: z
    .array(
      z.strictObject({
        atPick: z.int().min(1).max(300),
        userTeam: teamCode,
        cpuTeam: teamCode,
        userSends: tradeSide,
        cpuSends: tradeSide,
      }),
    )
    .max(100),
});
export type SaveMockInput = z.infer<typeof saveMockSchema>;
