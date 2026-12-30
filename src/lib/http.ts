import type { z } from 'zod';
import { ApiError } from '@/lib/admin/errors';

/** Never cached: these answers depend on who is asking. */
export const json = (body: unknown, status: number, headers: Headers) => {
  headers.set('Cache-Control', 'private, no-store');
  return Response.json(body, { status, headers });
};

/** Reads and validates a JSON body, throwing an ApiError the caller can show. */
export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<z.output<S>> {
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
