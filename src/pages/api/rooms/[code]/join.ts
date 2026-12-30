import { joinRoom } from '@/lib/rooms/actions';
import { rememberName, roomRoute } from '@/lib/rooms/route';
import { joinSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(joinSchema, async (caller, { displayName }) => {
  await joinRoom(caller.code, caller.userId, displayName);
  await rememberName(caller, displayName);
});
