import type { APIContext, APIRoute } from 'astro';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import type { z } from 'zod';
import { ApiError } from '@/lib/admin/errors';
import { json, readBody } from '@/lib/http';
import { limitByAddress, limitByUser } from '@/lib/rateLimit';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface Caller {
  userId: string;
  supabase: ReturnType<typeof createSupabaseServerClient>;
  /** The room in the address, or an empty string on /api/rooms. */
  code: string;
}

/**
 * Every room endpoint goes through here: it checks the session with the auth server, validates
 * the body, and turns errors into safe messages. Whether the caller is in the room, or its
 * host, is checked by the action itself against the room it loads.
 */
export function roomRoute<S extends z.ZodType>(
  schema: S,
  handler: (caller: Caller, input: z.output<S>, context: APIContext) => Promise<unknown>,
  /** Set on endpoints that create something, to stop floods. Picks must never wait in line. */
  limit?: 'rooms',
): APIRoute {
  return async (context) => {
    const headers = new Headers();
    try {
      if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
        throw new ApiError(503, 'Draft rooms are not set up yet.');
      }
      const { request, cookies, params } = context;
      if (limit) await limitByAddress(request);
      const supabase = createSupabaseServerClient({ request, cookies, responseHeaders: headers });
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new ApiError(401, 'Your session has ended. Reload the page.');
      if (limit) await limitByUser(limit, data.user.id);
      const input = await readBody(request, schema);
      const caller = { userId: data.user.id, supabase, code: params.code ?? '' };
      return json((await handler(caller, input, context)) ?? { ok: true }, 200, headers);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status, headers);
      console.error('Room request failed', error);
      return json({ error: 'Something went wrong on our side. Try again.' }, 500, headers);
    }
  };
}

/** Remembers the name for next time. Not worth failing a request over. */
export async function rememberName({ supabase, userId }: Caller, name: string) {
  await supabase.from('user_profiles').update({ display_name: name }).eq('id', userId);
}
