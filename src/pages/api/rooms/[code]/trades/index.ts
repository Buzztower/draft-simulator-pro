import { proposeTrade } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { proposeSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(proposeSchema, ({ code, userId }, input) =>
  proposeTrade(code, userId, input),
);
