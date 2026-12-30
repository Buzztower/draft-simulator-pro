import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { PositionPill } from '@/components/ui/PositionPill';
import { TeamBadge } from '@/components/ui/TeamBadge';
import type { BoardPlayer, DraftNightData } from '@/lib/admin/types';
import { POSITIONS, type Position } from '@/lib/draft/display';
import { fold } from '@/lib/draft/players';
import type { TeamCode } from '@/lib/draft/teams';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { callAdmin, useSave } from './api';
import { NflverseCheck } from './NflverseCheck';
import { StatusLine } from './StatusLine';
import { TeamSelect } from './TeamSelect';
import { useEntryQueue, type Entry } from './useEntryQueue';

const SHOWN = 8;
const LAST = 300;

/** Every word has to start a word of the player's name, school or position. */
function search(players: readonly BoardPlayer[], query: string): BoardPlayer[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return players.slice(0, SHOWN);
  const found: BoardPlayer[] = [];
  for (const player of players) {
    const text = ` ${fold(`${player.name} ${player.position} ${player.school}`)}`;
    const plain = text.replace(/['’.-]/g, '');
    if (words.every((word) => text.includes(` ${word}`) || plain.includes(` ${word}`))) {
      found.push(player);
      if (found.length === SHOWN) break;
    }
  }
  return found;
}

export function DraftNightConsole({
  initial,
  rehearsing,
}: {
  initial: DraftNightData;
  /** Before the draft starts, when anything entered can only be a test. */
  rehearsing: boolean;
}) {
  const { slots, board } = initial;
  const { entries, enter, replace, drop } = useEntryQueue(initial.picks);
  const { busy, status, run } = useSave();
  const slotAt = useMemo(() => new Map(slots.map((slot) => [slot.overall, slot])), [slots]);
  const player = useRef<HTMLInputElement>(null);

  const nextOpen = (after: number, taken: ReadonlyMap<number, Entry> = entries) => {
    let overall = after + 1;
    while (taken.has(overall)) overall += 1;
    return Math.min(overall, LAST);
  };
  const formFor = (overall: number, taken: ReadonlyMap<number, Entry> = entries) => {
    const entry = taken.get(overall);
    const slot = slotAt.get(overall);
    const offBoard = entry && !entry.prospectId ? entry : null;
    return {
      overall: String(overall),
      round: entry?.round ?? slot?.round ?? slots.at(-1)?.round ?? 1,
      team: (entry?.team ?? slot?.team ?? '') as TeamCode | '',
      query: offBoard?.name ?? '',
      /** Typing in a player who is not on the board. */
      custom: !!offBoard,
      position: (offBoard?.position ?? '') as Position | '',
      school: offBoard?.school ?? '',
      /** The marked row. Null until someone types or presses an arrow. */
      marked: entry?.prospectId ? 0 : (null as number | null),
      problem: '',
    };
  };
  const [form, setForm] = useState(() => formFor(nextOpen(0)));
  const change = (part: Partial<typeof form>) =>
    setForm((current) => ({ ...current, problem: '', ...part }));

  const overall = Number(form.overall);
  const valid = Number.isInteger(overall) && overall >= 1 && overall <= LAST;
  const existing = entries.get(overall);

  const matches = useMemo(() => {
    const takenElsewhere = new Set(
      [...entries.values()].filter((e) => e.overall !== overall).map((e) => e.prospectId),
    );
    const open = board.filter((p) => !takenElsewhere.has(p.id));
    const current = !form.query && open.find((p) => p.id === existing?.prospectId);
    return search(current ? [current, ...open.filter((p) => p !== current)] : open, form.query);
  }, [board, entries, existing, form.query, overall]);
  const typed = form.query.trim();
  /** The last row offers to add whoever was typed. */
  const rows = matches.length + (typed ? 1 : 0);
  const marked = form.marked === null ? null : Math.min(form.marked, rows - 1);

  const goTo = (target: number) => {
    setForm(formFor(target));
    player.current?.focus();
  };

  const submit = (
    chosen: Omit<BoardPlayer, 'id' | 'rank' | 'school'> & {
      id: string | null;
      school: string | null;
    },
  ) => {
    if (!valid) return change({ problem: `Enter a pick from 1 to ${LAST}` });
    if (!form.team) return change({ problem: 'Choose the team that made the pick' });
    const { id, name, position, school } = chosen;
    void enter({
      overall,
      round: form.round,
      team: form.team,
      prospectId: id,
      name,
      position,
      school,
    });
    // The queue's state lands with this render, so the pick just made is skipped by hand.
    setForm(formFor(nextOpen(overall)));
    player.current?.focus();
  };

  const choose = (index: number) => {
    const match = matches[index];
    if (match) submit(match);
    else if (typed) change({ custom: true });
  };
  const submitCustom = () => {
    if (typed.length < 2) return change({ problem: 'Enter the player’s name' });
    if (!form.position) return change({ problem: 'Choose a position' });
    submit({ id: null, name: typed, position: form.position, school: form.school.trim() || null });
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setForm(formFor(valid ? overall : nextOpen(0)));
      player.current?.focus();
    } else if (form.custom) {
      if (event.key === 'Enter' && !event.repeat) {
        event.preventDefault();
        submitCustom();
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (event.target !== player.current || rows === 0) return;
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      change({ marked: marked === null ? 0 : (marked + by + rows) % rows });
    } else if (event.key === 'Enter' && !event.repeat) {
      if ((event.target as HTMLElement).closest('button')) return;
      event.preventDefault();
      // In the pick, round or team box, Enter moves on to the player.
      if (event.target !== player.current) player.current?.focus();
      else if (marked !== null) choose(marked);
    }
  };

  const list = [...entries.values()].sort((a, b) => b.overall - a.overall);
  const refresh = async () => {
    const fresh = await callAdmin<DraftNightData>('GET', 'draft-picks');
    replace(fresh.picks);
  };
  const remove = (entry: Entry) =>
    run(async () => {
      // One that was never saved has nothing to remove on the server.
      if (entry.state === 'saved') {
        await callAdmin('DELETE', 'draft-picks', { overall: entry.overall });
      }
      drop(entry.overall);
      return `Pick ${entry.overall} removed.`;
    });

  return (
    <div className="grid gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        {rehearsing && (
          <p className="mb-6 max-w-prose border-l-3 border-amber pl-4 text-label">
            <strong className="font-semibold text-amber">Rehearsal.</strong> The {DRAFT_YEAR} draft
            has not started, so anything entered now is a test. It shows on room leaderboards right
            away, so clear it when you are done.
          </p>
        )}
        <section aria-labelledby="entry-heading" onKeyDown={onKey}>
          <div className="flex items-end gap-4">
            <h2
              id="entry-heading"
              className="shrink-0 font-display text-6xl leading-none font-bold"
            >
              Pick {valid ? overall : '?'}
            </h2>
            {form.team && (
              <span className="pb-1">
                <TeamBadge code={form.team} showName />
              </span>
            )}
          </div>
          <p className={`mt-2 min-h-5 text-label ${existing ? 'text-amber' : 'text-secondary'}`}>
            {existing
              ? `Already in: ${existing.name} to ${existing.team}. Saving replaces it.`
              : slotAt.has(overall) || !valid
                ? ''
                : 'This pick is not in the draft order. Check the round and team.'}
          </p>
          <div className="mt-3 grid grid-cols-[5.5rem_5rem_minmax(0,1fr)] gap-3">
            <Field label="Pick">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={LAST}
                value={form.overall}
                className="font-mono"
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  const target = Number(event.target.value);
                  if (Number.isInteger(target) && target >= 1 && target <= LAST) {
                    setForm(formFor(target));
                  } else change({ overall: event.target.value });
                }}
              />
            </Field>
            <Field label="Round">
              <Select
                value={form.round}
                onChange={(event) => change({ round: Number(event.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <Field label="Team (change if traded)">
              <TeamSelect
                empty="Choose"
                value={form.team}
                onChange={(event) => change({ team: event.target.value as TeamCode | '' })}
              />
            </Field>
          </div>
          <Field label="Player" className="mt-3">
            <Input
              ref={player}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder="Name, school or position"
              className="min-h-14 text-lg! font-semibold"
              value={form.query}
              {...(!form.custom && {
                role: 'combobox',
                'aria-expanded': rows > 0,
                'aria-controls': 'player-matches',
                'aria-autocomplete': 'list',
                'aria-activedescendant': marked === null ? undefined : `match-${marked}`,
              })}
              onChange={(event) =>
                change({ query: event.target.value, marked: event.target.value.trim() ? 0 : null })
              }
            />
          </Field>
          {form.custom ? (
            <div className="mt-3 grid grid-cols-2 gap-3 rounded-sm border border-border bg-surface p-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
              <Field label="Position">
                <Select
                  autoFocus
                  value={form.position}
                  onChange={(event) => change({ position: event.target.value as Position | '' })}
                >
                  <option value="">Choose</option>
                  {POSITIONS.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              </Field>
              <Field label="School">
                <Input
                  value={form.school}
                  maxLength={80}
                  onChange={(event) => change({ school: event.target.value })}
                />
              </Field>
              <div className="col-span-full flex items-end gap-2 sm:col-span-1">
                <Button variant="primary" onClick={submitCustom}>
                  Save pick
                </Button>
                <Button variant="quiet" onClick={() => change({ custom: false, marked: 0 })}>
                  Back
                </Button>
              </div>
              <p className="col-span-full text-label text-secondary">
                For a player who is not on our board. Nobody can have mocked them, so they only
                count towards position points.
              </p>
            </div>
          ) : (
            <ul
              id="player-matches"
              role="listbox"
              aria-label="Players"
              className="mt-2 border-t border-border"
            >
              {matches.map((match, index) => (
                <Match
                  key={match.id}
                  id={`match-${index}`}
                  marked={index === marked}
                  onChoose={() => choose(index)}
                >
                  <span className="w-9 text-right font-mono text-data text-secondary tabular-nums">
                    {match.rank}
                  </span>
                  <PositionPill position={match.position} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-display text-xl font-semibold">{match.name}</span>
                    <span className="ml-3 text-label text-secondary">{match.school}</span>
                  </span>
                </Match>
              ))}
              {typed && (
                <Match
                  id={`match-${matches.length}`}
                  marked={marked === matches.length}
                  onChoose={() => choose(matches.length)}
                >
                  <span className="text-label">
                    Not listed? Add <strong className="font-semibold">{typed}</strong>
                  </span>
                </Match>
              )}
            </ul>
          )}
          <p role="alert" className="mt-3 min-h-5 text-label text-red">
            {form.problem}
          </p>
          <p className="hidden text-label text-secondary sm:block">
            Type, then <Key>Enter</Key> to save and move on. <Key>↑</Key> <Key>↓</Key> choose,{' '}
            <Key>Shift Tab</Key> goes back to the team, <Key>Esc</Key> clears.
          </p>
        </section>
      </div>

      <div className="min-w-0 space-y-12">
        <section aria-labelledby="picks-heading">
          <h2 id="picks-heading" className="font-display text-heading font-bold">
            {entries.size} of {Math.max(slots.length, entries.size)} picks in
          </h2>
          {!initial.orderIsFinal && (
            <p className="mt-2 max-w-prose text-label text-secondary">
              No compensatory picks are in the draft order yet. Add them on the Draft order tab
              first, or pick numbers after round 3 will be off.
            </p>
          )}
          <StatusLine status={status} className="mt-2 min-h-5" />
          {/* Read out as each pick is saved, or not. */}
          <p className="sr-only" aria-live="polite">
            {announce(list)}
          </p>
          {list.length === 0 ? (
            <p className="mt-2 text-label text-secondary">The first pick will show up here.</p>
          ) : (
            <ol className="mt-2 max-h-136 overflow-y-auto border-y border-border" tabIndex={0}>
              {list.map((entry) => (
                <EntryRow
                  key={entry.overall}
                  entry={entry}
                  busy={busy}
                  onEdit={() => goTo(entry.overall)}
                  onRetry={() => void enter(entry)}
                  onRemove={() => void remove(entry)}
                />
              ))}
            </ol>
          )}
          {rehearsing && list.length > 0 && (
            <ClearAll
              busy={busy}
              onClear={() =>
                void run(async () => {
                  await callAdmin('DELETE', 'draft-picks', { rehearsal: true });
                  for (const { overall: n } of list) drop(n);
                  setForm(formFor(1, new Map()));
                  return 'Every test pick is gone.';
                })
              }
            />
          )}
        </section>
        <NflverseCheck onChanged={refresh} />
      </div>
    </div>
  );
}

/** What to say about the picks on their way: failures first, then the newest one saved. */
function announce(list: readonly Entry[]): string {
  const failed = list.filter((entry) => entry.state === 'failed');
  if (failed.length > 0) return `Not saved: ${failed.map((e) => `pick ${e.overall}`).join(', ')}`;
  const [last] = list;
  return last?.state === 'saved' ? `Pick ${last.overall} saved, ${last.name} to ${last.team}` : '';
}

const Key = ({ children }: { children: string }) => (
  <kbd className="rounded-xs border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-data text-primary">
    {children}
  </kbd>
);

function Match(props: {
  id: string;
  marked: boolean;
  onChoose: () => void;
  children: React.ReactNode;
}) {
  return (
    <li
      id={props.id}
      role="option"
      aria-selected={props.marked}
      // Keeps the cursor in the box, so typing can go straight on.
      onPointerDown={(event) => event.preventDefault()}
      onClick={props.onChoose}
      className={`flex min-h-11 cursor-pointer items-center gap-3 border-b border-l-3 border-b-border px-2 ${
        props.marked ? 'border-l-cyan bg-elevated' : 'border-l-transparent hover:bg-surface'
      }`}
    >
      {props.children}
    </li>
  );
}

function EntryRow(props: {
  entry: Entry;
  busy: boolean;
  onEdit: () => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const { entry, busy, onEdit, onRetry, onRemove } = props;
  const [sure, setSure] = useState(false);
  const name = `pick ${entry.overall}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 border-b border-border py-1 last:border-b-0">
      <span className="w-9 text-right font-display text-2xl font-bold">{entry.overall}</span>
      <TeamBadge code={entry.team} />
      <span className="min-w-0 flex-1 basis-32 truncate text-label">
        <span className="font-semibold">{entry.name}</span>{' '}
        <span className="font-mono text-data text-secondary">{entry.position}</span>
        {entry.state === 'saving' && <span className="text-secondary"> saving</span>}
      </span>
      <span className="ml-auto flex">
        {entry.state === 'failed' && (
          <Button variant="quiet" className="px-3 text-amber!" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button variant="quiet" className="px-3" aria-label={`Edit ${name}`} onClick={onEdit}>
          Edit
        </Button>
        <Button
          variant="quiet"
          className={`px-3 ${sure ? 'text-red!' : ''}`}
          disabled={busy || entry.state === 'saving'}
          aria-label={`${sure ? 'Really remove' : 'Remove'} ${name}`}
          onBlur={() => setSure(false)}
          onClick={() => (sure ? onRemove() : setSure(true))}
        >
          {sure ? 'Really?' : 'Remove'}
        </Button>
      </span>
      {entry.state === 'failed' && (
        <p className="w-full pb-1 pl-12 text-label text-red">Not saved. {entry.problem}</p>
      )}
    </li>
  );
}

function ClearAll({ busy, onClear }: { busy: boolean; onClear: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Button
      className="mt-4"
      disabled={busy}
      onBlur={() => setSure(false)}
      onClick={() => {
        if (sure) onClear();
        setSure(!sure);
      }}
    >
      {sure ? 'Really clear every test pick?' : 'Clear test picks'}
    </Button>
  );
}
