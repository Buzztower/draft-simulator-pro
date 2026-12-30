import { useEffect, useState } from 'react';
import { clockTone } from '@/lib/draft/display';
import { secondsLeft } from '@/lib/rooms/draft';
import type { RoomSnapshot } from '@/lib/rooms/types';
import { post } from './api';

const TICK_MS = 250;
const RETRY_MS = 3000;

/** Null until the first read of the room, so the server and browser draw the same thing. */
type Offset = number | null;

const left = (room: RoomSnapshot, offset: Offset) =>
  secondsLeft(room, offset === null ? Date.parse(room.now) : Date.now() + offset);

/** Reruns `read` on a timer. React skips the render when the result is the same. */
function useTicking<T extends string | number>(read: () => T, running: boolean): T {
  const [, setValue] = useState<T>(read);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setValue(read()), TICK_MS);
    return () => clearInterval(timer);
  });
  return read();
}

/** Whole seconds left on the clock. */
export const useSecondsLeft = (room: RoomSnapshot, offset: Offset) =>
  useTicking(() => Math.ceil(left(room, offset)), room.status === 'active');

/** Only the colour, so the whole room does not render every second. */
export const useClockTone = (room: RoomSnapshot, offset: Offset) =>
  useTicking(() => clockTone(left(room, offset)), room.status === 'active');

/**
 * Asks the server to pick once time is up. Everyone in the room does, a moment apart, and the
 * first one counts. If nobody is here, the every-minute sweep on the server does it.
 */
export function useAutoAdvance(
  room: RoomSnapshot,
  offset: Offset,
  /** This browser's place in line, from 0. */
  turn: number,
  refresh: () => Promise<void>,
) {
  const { status, version, code, deadlineAt } = room;
  useEffect(() => {
    if (status !== 'active' || !deadlineAt || offset === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      await post(`/${code}/advance`).catch(() => {});
      await refresh();
      timer = setTimeout(ask, RETRY_MS);
    };
    const wait = Date.parse(deadlineAt) - (Date.now() + offset);
    timer = setTimeout(ask, Math.max(0, wait) + 100 + Math.min(turn, 5) * 400);
    return () => clearTimeout(timer);
    // A new version means a new deadline, or that someone else's request went through.
  }, [status, version, code, deadlineAt, offset === null, turn, refresh]); // eslint-disable-line react-hooks/exhaustive-deps
}
