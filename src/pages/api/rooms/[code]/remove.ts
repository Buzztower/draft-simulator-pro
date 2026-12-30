import { removeMember } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { removeSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(removeSchema, ({ code, userId }, input) =>
  removeMember(code, userId, input.userId),
);
