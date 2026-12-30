import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealPickRow } from '@/lib/admin/types';
import type { Position } from '@/lib/draft/display';
import { callAdmin } from './api';

/** What is typed in, shown at once and sent in the background. */
export interface Entry extends RealPickRow {
  state: 'saved' | 'saving' | 'failed';
  problem?: string;
}

export type NewPick = Omit<RealPickRow, 'source'>;

/**
 * Lets the next pick be typed while the last one saves. Picks go out one at a time, in order,
 * so a correction can never be overtaken by the pick it corrects.
 */
export function useEntryQueue(initial: RealPickRow[]) {
  const [entries, setEntries] = useState<ReadonlyMap<number, Entry>>(
    () => new Map(initial.map((pick) => [pick.overall, { ...pick, state: 'saved' }])),
  );
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const put = useCallback(
    (entry: Entry) => setEntries((current) => new Map(current).set(entry.overall, entry)),
    [],
  );

  const enter = useCallback(
    (pick: NewPick) => {
      put({ ...pick, source: 'manual', state: 'saving' });
      const { overall, round, team, prospectId, name, position, school } = pick;
      const body = prospectId
        ? { overall, round, team, prospectId }
        : {
            overall,
            round,
            team,
            player: { name, position: position as Position, school: school ?? '' },
          };
      const send = line.current.then(async () => {
        try {
          const saved = await callAdmin<RealPickRow>('POST', 'draft-picks', body);
          put({ ...saved, state: 'saved' });
        } catch (error) {
          put({ ...pick, source: 'manual', state: 'failed', problem: (error as Error).message });
        }
      });
      line.current = send;
      return send;
    },
    [put],
  );

  /** Replaces the list with what the server has, keeping anything it has not accepted yet. */
  const replace = useCallback((picks: RealPickRow[]) => {
    setEntries((current) => {
      const next = new Map<number, Entry>(
        picks.map((pick) => [pick.overall, { ...pick, state: 'saved' }]),
      );
      for (const entry of current.values()) {
        if (entry.state !== 'saved') next.set(entry.overall, entry);
      }
      return next;
    });
  }, []);

  const drop = useCallback((overall: number) => {
    setEntries((current) => {
      const next = new Map(current);
      next.delete(overall);
      return next;
    });
  }, []);

  const unsaved = [...entries.values()].some((entry) => entry.state !== 'saved');
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  return { entries, enter, replace, drop };
}
