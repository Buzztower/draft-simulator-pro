import { makeRoomPick } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { pickSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(pickSchema, ({ code, userId }, input) =>
  makeRoomPick(code, userId, input),
);
