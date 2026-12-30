/** Opens a guest session if there is none. The Supabase client loads only when it is needed. */
export async function ensureSession() {
  await (await import('@/lib/supabase/browser')).ensureSession();
}

/** Posts to a room endpoint. The message of anything it throws can be shown as it is. */
export async function post<T = unknown>(path: string, body: object = {}): Promise<T> {
  const response = await fetch(`/api/rooms${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error('You look offline. Check your connection.');
  });
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.error ?? 'That did not go through. Try again.');
  return answer;
}
