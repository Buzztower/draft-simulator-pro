import type { APIRoute } from 'astro';
import { createElement } from 'react';
import { RoomCard } from '@/lib/og/cards';
import { cardResponse } from '@/lib/og/respond';
import { loadRealPicks, readFinishedRoom } from '@/lib/rooms/load';
import { cardVersion, scoreAgainstReality } from '@/lib/rooms/scores';
import { ROOM_CODE } from '@/lib/rooms/types';

/** Short, because the standings move with every pick on draft night. */
const ONE_MINUTE = 'public, max-age=60, s-maxage=60';

/** Null unless the room is finished and some of the real draft is in. */
async function standings(code: string) {
  if (!ROOM_CODE.test(code)) return null;
  const [finished, real] = await Promise.all([readFinishedRoom(code), loadRealPicks()]);
  if (!finished || real.length === 0) return null;
  const { room, board, late, name } = finished;
  return { name, result: scoreAgainstReality(room, board, real, late), entered: real.length };
}

/** Scoring is quick and always current. Only the drawing is kept, for as long as it is right. */
export const GET: APIRoute = async (context) => {
  const card = await standings(context.params.code ?? '');
  return cardResponse(context, async () => card && createElement(RoomCard, card), {
    cacheControl: ONE_MINUTE,
    version: card ? cardVersion(card.result, card.entered) : '',
  });
};
