import type { APIContext, APIRoute } from 'astro';
import { z } from 'zod';
import { getAdminSession, type AdminSession } from './auth';
import { ApiError, describeDatabaseError } from './errors';

type Admin = Extract<AdminSession, { status: 'admin' }>;

const json = (body: unknown, status: number, headers: Headers) => {
  headers.set('Cache-Control', 'private, no-store');
  return Response.json(body, { status, headers });
};

async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  // Browsers cannot send JSON across origins without a CORS preflight, which we never allow.
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
    throw new ApiError(415, 'Send JSON');
  }
  const body: unknown = await request.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) {
    const { path, message } = result.error.issues[0]!;
    throw new ApiError(400, path.length > 0 ? `${path.join('.')}: ${message}` : message);
  }
  return result.data;
}

/**
 * The only way to write an /api/admin endpoint: it answers 401 or 403 before the body is
 * read, then validates, runs the handler and turns errors into safe messages.
 */
export function adminRoute<S extends z.ZodType>(
  schema: S,
  handler: (admin: Admin, input: z.output<S>, context: APIContext) => Promise<unknown>,
): APIRoute {
  return async (context) => {
    const headers = new Headers();
    try {
      const session = await getAdminSession(context, headers);
      if (session.status === 'signed_out') return json({ error: 'Sign in first' }, 401, headers);
      if (session.status === 'forbidden') return json({ error: 'Admins only' }, 403, headers);
      const input =
        context.request.method === 'GET'
          ? (undefined as z.output<S>)
          : await readBody(context.request, schema);
      return json((await handler(session, input, context)) ?? { ok: true }, 200, headers);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status, headers);
      const known = describeDatabaseError(error);
      if (known) return json({ error: known.message }, known.status, headers);
      console.error('Admin request failed', error);
      return json({ error: 'Something went wrong on our side. Try again.' }, 500, headers);
    }
  };
}

export const noBody = z.undefined();
