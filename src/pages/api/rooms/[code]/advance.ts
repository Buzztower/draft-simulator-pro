import { advanceExpired } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { empty } from '@/lib/rooms/schemas';

/** Browsers in the room call this when they see the clock reach zero. The cron is the backup. */
export const POST = roomRoute(empty, async ({ code, userId }) => ({
  picked: await advanceExpired(code, userId),
}));
