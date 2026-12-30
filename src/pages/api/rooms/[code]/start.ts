import { startRoom } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { empty } from '@/lib/rooms/schemas';

export const POST = roomRoute(empty, ({ code, userId }) => startRoom(code, userId));
