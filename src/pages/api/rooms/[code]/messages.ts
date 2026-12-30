import { postMessage } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { messageSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(messageSchema, ({ code, userId }, { body }) =>
  postMessage(code, userId, body),
);
