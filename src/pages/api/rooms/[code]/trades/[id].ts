import { answerTrade } from '@/lib/rooms/actions';
import { roomRoute } from '@/lib/rooms/route';
import { answerSchema } from '@/lib/rooms/schemas';

export const POST = roomRoute(answerSchema, ({ code, userId }, { answer }, { params }) =>
  answerTrade(code, userId, Number(params.id), answer),
);
