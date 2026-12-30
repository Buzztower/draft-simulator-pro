import { createRoom } from '@/lib/rooms/actions';
import { rememberName, roomRoute } from '@/lib/rooms/route';
import { createRoomSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(
  createRoomSchema,
  async (caller, input) => {
    const code = await createRoom(caller.userId, input);
    await rememberName(caller, input.displayName);
    return { code };
  },
  'rooms',
);
