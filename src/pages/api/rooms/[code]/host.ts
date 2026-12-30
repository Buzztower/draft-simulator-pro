import { hostAction } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { hostSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(hostSchema, ({ code, userId }, input) =>
  hostAction(code, userId, input),
);
