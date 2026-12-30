/** Stops floods of new mocks and rooms, using the rate limiters in wrangler.jsonc. */
import { ApiError } from '@/lib/admin/errors';

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

async function check(name: 'WRITES_PER_USER' | 'WRITES_PER_IP', key: string) {
  // Loaded here because the module only exists inside the Worker.
  const { env } = await import('cloudflare:workers');
  const limiter = env[name] as RateLimiter | undefined;
  if (!limiter) return;
  const { success } = await limiter.limit({ key });
  if (!success) throw new ApiError(429, 'That was a lot at once. Wait a minute, then try again.');
}

/** Before the session check, so a flood without a session costs nothing further. */
export const limitByAddress = (request: Request) =>
  check('WRITES_PER_IP', request.headers.get('CF-Connecting-IP') ?? 'unknown');

/** Each kind of write has its own count. */
export const limitByUser = (kind: 'mocks' | 'rooms', userId: string) =>
  check('WRITES_PER_USER', `${kind}:${userId}`);
