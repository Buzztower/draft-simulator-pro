import { z } from 'zod';
import { NEED_POSITIONS } from '@/lib/admin/types';
import { POSITIONS } from '@/lib/draft/display';
import { TEAMS } from '@/lib/draft/teams';

const teamCode = z.enum(TEAMS.map((team) => team.code));
const season = z.int().min(2026).max(2035);
const id = z.int().positive();
const text = (max: number) => z.string().trim().max(max);
/** Optional free text, where blank means none. */
const note = text(300)
  .nullish()
  .transform((value) => value || null);

export const deleteSchema = z.strictObject({ id });

export const tradedPickSchema = z
  .strictObject({
    id: id.optional(),
    season,
    round: z.int().min(1).max(7),
    originalTeam: teamCode,
    toTeam: teamCode,
    note,
    announcedDate: z.iso.date().nullish(),
  })
  .refine((pick) => pick.originalTeam !== pick.toTeam, {
    message: 'Pick two different teams',
    path: ['toTeam'],
  });

export const extraPickSchema = z.strictObject({
  id: id.optional(),
  season,
  round: z.int().min(3, 'Extra picks are in rounds 3 to 7').max(7),
  positionInRound: z.int().min(1).max(40),
  originalTeam: teamCode,
  toTeam: teamCode.nullish(),
  kind: z.enum(['compensatory', 'resolution']),
  note,
});

export const teamBaselineSchema = z
  .strictObject({
    capSpaceM: z.number().min(-500).max(500).nullable(),
    needs: z.partialRecord(z.enum(NEED_POSITIONS), z.int().min(1).max(5)),
  })
  .partial()
  .refine((edit) => Object.keys(edit).length > 0, 'Nothing to change');

export const prospectEditSchema = z
  .strictObject({
    fullName: text(80).min(1),
    position: z.enum(POSITIONS),
    school: text(80).min(1),
    blurb: text(1000).transform((value) => value || null),
    isActive: z.boolean(),
  })
  .partial()
  .refine((edit) => Object.keys(edit).length > 0, 'Nothing to change');

export const prospectMoveSchema = z.strictObject({
  id: z.uuid(),
  rank: z.int().min(1).max(1000),
});

export const boardImportSchema = z.strictObject({
  csv: z.string().min(1, 'The file is empty').max(500_000, 'The file is too large'),
  removePlaceholders: z.boolean(),
});

const overall = z.int().min(1).max(300);

/** A real pick: someone from the board by id, or a player who was not on it. */
export const realPickSchema = z
  .strictObject({
    overall,
    round: z.int().min(1).max(7),
    team: teamCode,
    prospectId: z.uuid().nullish(),
    player: z
      .strictObject({
        name: text(80).min(2, 'Enter the player’s name'),
        position: z.enum(POSITIONS),
        school: text(80).transform((value) => value || null),
      })
      .nullish(),
  })
  .refine((pick) => !pick.prospectId !== !pick.player, 'Choose a player or type one in');
export type RealPickInput = z.infer<typeof realPickSchema>;

export const removeRealPickSchema = z.union([
  z.strictObject({ overall }),
  z.strictObject({ rehearsal: z.literal(true) }),
]);
export const useNflverseSchema = z.strictObject({
  overalls: z.array(overall).min(1).max(300),
});
