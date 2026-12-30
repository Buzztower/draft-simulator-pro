/** Validation for the room endpoints. Never import this from an island. */
import { z } from 'zod';
import { CHAOS_LEVELS } from '@/lib/simulator/types';
import { teamCode, tradeSide } from '@/lib/simulator/schemas';
import { MAX_MESSAGE, MAX_NAME, MAX_ROOM_NAME, ROOM_MODES, ROOM_TIMERS } from './types';

/** No control characters or invisible direction marks, which can garble a list of names. */
const text = (max: number, what: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${what}`)
    .max(max, `Keep it to ${max} characters`)
    .regex(/^[^\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/u, 'Use plain text');

const overall = z.int().min(1).max(300);

export const createRoomSchema = z
  .strictObject({
    name: text(MAX_ROOM_NAME, 'a room name'),
    displayName: text(MAX_NAME, 'your name'),
    rounds: z.int().min(1).max(7),
    mode: z.enum(ROOM_MODES),
    timerSec: z.int(),
    chaos: z.enum(CHAOS_LEVELS),
  })
  .refine(({ mode, timerSec }) => (ROOM_TIMERS[mode] as readonly number[]).includes(timerSec), {
    message: 'Choose one of the listed clocks',
  });
export type CreateRoomInput = z.infer<typeof createRoomSchema>;

export const joinSchema = z.strictObject({ displayName: text(MAX_NAME, 'your name') });
export const claimSchema = z.strictObject({ team: teamCode, claimed: z.boolean() });
export const pickSchema = z.strictObject({ overall, prospectId: z.uuid() });
export const removeSchema = z.strictObject({ userId: z.uuid() });
export const messageSchema = z.strictObject({ body: text(MAX_MESSAGE, 'a message') });
/** currentPick is what the host was looking at, so a late click cannot hit the next pick. */
export const hostSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('pause') }),
  z.strictObject({ action: z.literal('resume') }),
  z.strictObject({ action: z.literal('autopick'), currentPick: overall }),
  z.strictObject({ action: z.literal('undo'), currentPick: overall }),
]);
export type HostAction = z.infer<typeof hostSchema>;

export const proposeSchema = z
  .strictObject({
    fromTeam: teamCode,
    toTeam: teamCode,
    offered: tradeSide,
    requested: tradeSide,
  })
  .refine(({ fromTeam, toTeam }) => fromTeam !== toTeam, 'Choose two different teams');
export type ProposeInput = z.infer<typeof proposeSchema>;
export const answerSchema = z.strictObject({ answer: z.enum(['accept', 'reject', 'withdraw']) });
export const empty = z.strictObject({});
