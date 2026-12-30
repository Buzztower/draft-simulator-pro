/** An error whose message is safe and useful to show the admin. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const DATABASE_ERRORS: Record<string, [status: number, message: string]> = {
  '23503': [400, 'That refers to something that is not in the database yet'],
  '23505': [409, 'That already exists'],
  '23514': [400, 'A value is out of range'],
  '42501': [403, 'Admins only'],
  P0002: [404, 'Not found'],
};

/** Turns a Postgres error code into a safe message. Null when the code is not one we expect. */
export function describeDatabaseError(error: unknown): ApiError | null {
  const code = (error as { code?: unknown } | null)?.code;
  const known = typeof code === 'string' ? DATABASE_ERRORS[code] : undefined;
  return known ? new ApiError(...known) : null;
}

/** Unwraps a Supabase result, throwing its error. */
export function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw error;
  return data as NonNullable<T>;
}

/** For an update or delete by id, where matching no row means it is gone. */
export function expectRow({ data, error }: { data: unknown[] | null; error: unknown }): void {
  if (error) throw error;
  if (!data?.length) throw new ApiError(404, 'Not found. Someone may have removed it.');
}
