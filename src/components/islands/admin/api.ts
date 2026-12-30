import { useCallback, useState } from 'react';

/** Calls an admin endpoint and throws the server's own message on failure. */
export async function callAdmin<T = unknown>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  }).catch(() => {
    throw new Error('No connection. Nothing was saved.');
  });
  const result = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (response.status === 401) throw new Error('You have been signed out. Reload to sign in.');
  if (!response.ok || !result) throw new Error(result?.error ?? 'Something went wrong. Try again.');
  return result;
}

export interface Status {
  tone: 'good' | 'bad';
  text: string;
}

/** Runs one save at a time and keeps the message to show for it. */
export function useSave() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const run = useCallback(async (work: () => Promise<string>) => {
    setBusy(true);
    setStatus(null);
    try {
      setStatus({ tone: 'good', text: await work() });
      return true;
    } catch (error) {
      setStatus({ tone: 'bad', text: (error as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, status, run };
}
