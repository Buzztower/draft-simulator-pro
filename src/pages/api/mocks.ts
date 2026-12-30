import type { APIRoute } from 'astro';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { ApiError } from '@/lib/admin/errors';
import { json, readBody } from '@/lib/http';
import { limitByAddress, limitByUser } from '@/lib/rateLimit';
import { saveMock } from '@/lib/simulator/mocks';
import { saveMockSchema } from '@/lib/simulator/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Saves a finished mock. Guests are welcome, but need the anonymous session the draft room
 * opens for them, so every mock has an owner and the secret key is never used for a stranger.
 */
export const POST: APIRoute = async ({ request, cookies }) => {
  const headers = new Headers();
  try {
    if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
      throw new ApiError(503, 'Saving mocks is not set up yet.');
    }
    await limitByAddress(request);
    const supabase = createSupabaseServerClient({ request, cookies, responseHeaders: headers });
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new ApiError(401, 'Your guest session has ended. Try saving again.');
    await limitByUser('mocks', data.user.id);
    const input = await readBody(request, saveMockSchema);
    return json({ slug: await saveMock(data.user.id, input) }, 201, headers);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status, headers);
    console.error('Saving a mock failed', error);
    return json({ error: 'Something went wrong on our side. Try again.' }, 500, headers);
  }
};
