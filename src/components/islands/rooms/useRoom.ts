import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomSnapshot } from '@/lib/rooms/types';

/** Loads after the room is on screen. Every call gets the same client. */
const loadClient = async () =>
  (await import('@/lib/supabase/browser')).createSupabaseBrowserClient();

/** Catches anything a dropped broadcast missed. */
const BACKUP_POLL_MS = 20_000;

/**
 * A room that stays current. The database broadcasts "changed" to everyone in the room, and
 * each browser reads the room again, so screens can lag for a moment but never disagree.
 */
export function useRoom(initial: RoomSnapshot, userId: string) {
  const [room, setRoom] = useState(initial);
  const [online, setOnline] = useState<ReadonlySet<string>>(() => new Set([userId]));
  const [connected, setConnected] = useState(true);
  /** How far the database's clock is ahead of this browser's, in milliseconds. */
  const [clockOffset, setClockOffset] = useState<number | null>(null);
  const reading = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  /** Reads the room. Calls made while a read is running share one more read after it. */
  const refresh = useCallback((): Promise<void> => {
    if (reading.current) {
      again.current = true;
      return reading.current;
    }
    const read = async () => {
      const supabase = await loadClient();
      do {
        again.current = false;
        const before = Date.now();
        const { data, error } = await supabase.rpc('get_room', { p_code: initial.code });
        if (error) continue;
        // Removed by the host. The page explains what happens next.
        if (!data) return location.reload();
        const next = data as RoomSnapshot;
        setClockOffset(Date.parse(next.now) - (before + Date.now()) / 2);
        setRoom((current) => (next.version >= current.version ? next : current));
      } while (again.current);
    };
    reading.current = read()
      // The backup poll tries again.
      .catch(() => {})
      .finally(() => (reading.current = null));
    return reading.current;
  }, [initial.code]);

  useEffect(() => {
    let closed = false;
    let leave = () => {};
    const connect = async () => {
      const supabase = await loadClient();
      await supabase.realtime.setAuth();
      if (closed) return;
      const channel = supabase.channel(`room:${initial.id}`, {
        config: { private: true, presence: { key: userId } },
      });
      leave = () => void supabase.removeChannel(channel);
      channel
        .on('broadcast', { event: 'changed' }, () => void refresh())
        .on('presence', { event: 'sync' }, () =>
          setOnline(new Set([userId, ...Object.keys(channel.presenceState())])),
        )
        .subscribe((status) => {
          setConnected(status === 'SUBSCRIBED');
          if (status !== 'SUBSCRIBED') return;
          void channel.track({});
          // Anything that happened before the channel opened.
          void refresh();
        });
    };
    connect().catch(() => setConnected(false));
    const poll = setInterval(() => void refresh(), BACKUP_POLL_MS);
    const onReturn = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      closed = true;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
      leave();
    };
  }, [initial.id, userId, refresh]);

  return { room, online, connected, clockOffset, refresh };
}
