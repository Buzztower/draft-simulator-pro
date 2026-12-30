import { claimTeam } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { claimSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(claimSchema, ({ code, userId }, { team, claimed }) =>
  claimTeam(code, userId, team, claimed),
);
