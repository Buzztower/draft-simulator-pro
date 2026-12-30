import { z } from 'zod';

export const healthReportSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  checkedAt: z.iso.datetime(),
  checks: z.object({
    worker: z.object({ status: z.literal('ok'), runtime: z.string() }),
    supabase: z.object({
      status: z.enum(['ok', 'not_configured', 'error']),
      latencyMs: z.number().int().nonnegative().optional(),
      detail: z.string().optional(),
    }),
  }),
});

export type HealthReport = z.infer<typeof healthReportSchema>;
type SupabaseCheck = HealthReport['checks']['supabase'];

export interface HealthOptions {
  supabaseUrl: string | undefined;
  publishableKey: string | undefined;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}

/** Reads one row of `teams`, which proves the API, the database and the migration together. */
async function checkSupabase(options: HealthOptions): Promise<SupabaseCheck> {
  const { supabaseUrl, publishableKey, timeoutMs = 3000 } = options;
  if (!supabaseUrl || !publishableKey) return { status: 'not_configured' };

  const fetcher = options.fetcher ?? ((input, init) => fetch(input, init));
  const startedAt = Date.now();
  try {
    const response = await fetcher(new URL('/rest/v1/teams?select=code&limit=1', supabaseUrl), {
      headers: { apikey: publishableKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel();
    const latencyMs = Date.now() - startedAt;
    // This endpoint is public, so upstream error bodies are never passed through.
    return response.ok
      ? { status: 'ok', latencyMs }
      : { status: 'error', latencyMs, detail: `HTTP ${response.status}` };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return {
      status: 'error',
      latencyMs: Date.now() - startedAt,
      detail: timedOut ? 'Timed out' : 'Unreachable',
    };
  }
}

export async function getHealthReport(options: HealthOptions): Promise<HealthReport> {
  const supabase = await checkSupabase(options);
  const overall = { ok: 'ok', not_configured: 'degraded', error: 'error' } as const;
  return healthReportSchema.parse({
    status: overall[supabase.status],
    checkedAt: new Date().toISOString(),
    checks: {
      worker: { status: 'ok', runtime: globalThis.navigator?.userAgent ?? 'unknown' },
      supabase,
    },
  });
}
