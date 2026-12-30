import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { Comparison, NflversePickRow } from '@/lib/admin/types';
import { callAdmin, useSave } from './api';
import { StatusLine } from './StatusLine';

const describe = (pick: NflversePickRow | null) =>
  pick
    ? `${pick.team}, ${pick.name}, ${pick.position}${pick.school ? `, ${pick.school}` : ''} (round ${pick.round})`
    : 'Nothing';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Compares what was typed in with the pipeline's copy of nflverse, once that is published. */
export function NflverseCheck({ onChanged }: { onChanged: () => Promise<void> }) {
  const [result, setResult] = useState<Comparison | null>(null);
  const { busy, status, run } = useSave();

  const summarise = (next: Comparison) => {
    setResult(next);
    if (!next.syncedAt) return 'nflverse has not published this draft yet.';
    const agree = next.matching.length + next.confirmed;
    return `${count(agree, 'pick matches', 'picks match')}, ${count(next.differences.length, 'differs', 'differ')}.`;
  };
  const check = () =>
    run(async () => summarise(await callAdmin<Comparison>('GET', 'draft-picks/reconcile')));
  const take = (overalls: number[]) =>
    run(async () => {
      const next = await callAdmin<Comparison>('POST', 'draft-picks/reconcile', { overalls });
      await onChanged();
      return `${count(overalls.length, 'pick', 'picks')} taken from nflverse. ${summarise(next)}`;
    });

  const usable = result?.differences.flatMap((d) => (d.theirs ? [d.overall] : [])) ?? [];
  return (
    <section aria-labelledby="nflverse-heading">
      <h2 id="nflverse-heading" className="font-display text-heading font-bold">
        Check against nflverse
      </h2>
      <p className="mt-2 max-w-prose text-label text-secondary">
        nflverse usually has the whole draft a few days after it ends. Our copy refreshes daily from
        April 30 to May 10. Checking changes nothing until you say so.
      </p>
      <Button className="mt-4" disabled={busy} onClick={() => void check()}>
        Check picks
      </Button>
      <StatusLine status={status} className="mt-3" />
      {result?.syncedAt && (
        <>
          <p className="mt-1 text-label text-secondary">
            Copied {new Date(result.syncedAt).toLocaleString('en-US')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {result.matching.length > 0 && (
              <Button disabled={busy} onClick={() => void take(result.matching)}>
                Confirm {count(result.matching.length, 'match', 'matches')}
              </Button>
            )}
            {usable.length > 1 && (
              <Button variant="trade" disabled={busy} onClick={() => void take(usable)}>
                Use nflverse for all {usable.length}
              </Button>
            )}
          </div>
          {result.differences.length > 0 && (
            <ul className="mt-4 border-t border-border" aria-label="Differences">
              {result.differences.map(({ overall, ours, theirs }) => (
                <li key={overall} className="flex items-center gap-4 border-b border-border py-2">
                  <span className="w-9 text-right font-display text-2xl font-bold">{overall}</span>
                  <dl className="min-w-0 flex-1 text-label">
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 text-secondary">Entered</dt>
                      <dd>{describe(ours)}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="w-16 shrink-0 text-secondary">nflverse</dt>
                      <dd>{describe(theirs)}</dd>
                    </div>
                  </dl>
                  {theirs && (
                    <Button
                      variant="quiet"
                      className="px-3 text-amber!"
                      disabled={busy}
                      aria-label={`Use it for pick ${overall}`}
                      onClick={() => void take([overall])}
                    >
                      Use it
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
