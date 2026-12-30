import { useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select } from '@/components/ui/Field';
import { TeamBadge } from '@/components/ui/TeamBadge';
import type { DraftOrderData, ExtraPickRow, TradedPickRow } from '@/lib/admin/types';
import { formatSlot } from '@/lib/draft/display';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { callAdmin, useSave, type Status } from './api';
import { StatusLine } from './StatusLine';
import { TeamSelect } from './TeamSelect';

type Send = (
  method: 'POST' | 'DELETE',
  path: string,
  body: unknown,
  done: string,
) => Promise<boolean>;

const ROUNDS = [1, 2, 3, 4, 5, 6, 7];

export function DraftOrderAdmin({ initial }: { initial: DraftOrderData }) {
  const [data, setData] = useState(initial);
  const { busy, status, run } = useSave();

  const send: Send = (method, path, body, done) =>
    run(async () => {
      const { order } = await callAdmin<{ order: 'updated' | 'no_games' }>(method, path, body);
      setData(await callAdmin<DraftOrderData>('GET', 'draft-order'));
      return order === 'updated'
        ? `${done} Draft order updated.`
        : `${done} The order will appear once the season's games are loaded.`;
    });

  return (
    <div className="grid gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Order slots={data.slots} />
      <div className="order-first space-y-12 lg:order-none">
        <Trades rows={data.trades} send={send} busy={busy} />
        <Extras rows={data.extras} send={send} busy={busy} />
      </div>
      <Toast status={status} />
    </div>
  );
}

/** Saves can start anywhere on a long page, so the result shows at the bottom of the screen. */
function Toast({ status }: { status: Status | null }) {
  return (
    <div
      className={`fixed inset-x-4 bottom-4 z-10 mx-auto max-w-lg rounded-sm border border-border-strong bg-surface px-4 py-3 ${status ? '' : 'sr-only'}`}
    >
      <StatusLine status={status} />
    </div>
  );
}

function Order({ slots }: { slots: DraftOrderData['slots'] }) {
  const [round, setRound] = useState(1);
  const shown = slots.filter((slot) => slot.round === round);
  const first = shown[0]?.overallPick ?? 1;
  return (
    <section aria-labelledby="order-heading">
      <h2 id="order-heading" className="font-display text-heading font-bold">
        {DRAFT_YEAR} order
      </h2>
      <div className="mt-3 flex" role="group" aria-label="Round">
        {ROUNDS.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === round}
            aria-label={`Round ${n}`}
            onClick={() => setRound(n)}
            className="-ml-px min-h-11 flex-1 border border-border-strong font-mono text-data text-secondary transition-colors first:ml-0 hover:bg-hover aria-pressed:bg-elevated aria-pressed:text-primary"
          >
            {n}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mt-6 max-w-prose text-secondary">
          No order yet. Run sync_games_and_order to load the season&apos;s games.
        </p>
      ) : (
        <ol className="mt-4 border-t border-border">
          {shown.map((slot) => (
            <li
              key={slot.overallPick}
              className="grid min-h-11 grid-cols-[3.25rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border"
            >
              <span className="font-mono text-data text-secondary tabular-nums">
                {formatSlot(round, slot.overallPick - first + 1)}
              </span>
              <TeamBadge code={slot.currentTeam} showName />
              <span className="py-1 text-label text-secondary">
                {slot.isCompensatory
                  ? ['Extra pick', slot.sourceNote].filter(Boolean).join('. ')
                  : slot.sourceNote}
              </span>
              <span className="font-mono text-data tabular-nums">
                <span className="sr-only">Overall </span>
                {slot.overallPick}
                {slot.isProjected && (
                  <span className="text-amber" title="Projected">
                    {' '}
                    P
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-label text-secondary">
        P marks a projected pick that can still move.
      </p>
    </section>
  );
}

const formText = (form: FormData, name: string) => String(form.get(name) ?? '');

function Trades({ rows, send, busy }: { rows: TradedPickRow[]; send: Send; busy: boolean }) {
  const [editing, setEditing] = useState<TradedPickRow | null>(null);
  const [formKey, setFormKey] = useState(0);
  const unchecked = rows.filter((row) => !row.checked).length;

  const close = () => {
    setEditing(null);
    setFormKey((key) => key + 1);
  };
  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await send(
      'POST',
      'traded-picks',
      {
        id: editing?.id,
        season: DRAFT_YEAR,
        round: Number(form.get('round')),
        originalTeam: formText(form, 'originalTeam'),
        toTeam: formText(form, 'toTeam'),
        announcedDate: formText(form, 'announcedDate') || null,
        note: formText(form, 'note'),
      },
      'Trade saved.',
    );
    if (saved) close();
  };
  const confirm = ({ id, round, originalTeam, toTeam, announcedDate }: TradedPickRow) =>
    send(
      'POST',
      'traded-picks',
      { id, season: DRAFT_YEAR, round, originalTeam, toTeam, announcedDate, note: null },
      'Trade confirmed.',
    );

  return (
    <section aria-labelledby="trades-heading">
      <h2 id="trades-heading" className="font-display text-heading font-bold">
        Traded picks
      </h2>
      <p className="mt-2 max-w-prose text-label text-secondary">
        One row per pick, showing who owns it now. If a pick is traded again, edit its row.
      </p>
      <form
        key={`${formKey}-${editing?.id}`}
        onSubmit={save}
        aria-label={editing ? 'Edit trade' : 'Add a trade'}
        className="mt-4 grid grid-cols-2 gap-3 rounded-sm border border-border bg-surface p-4"
      >
        <Field label="Round">
          <Select name="round" defaultValue={editing?.round ?? 1}>
            {ROUNDS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </Field>
        <Field label="Date">
          <Input name="announcedDate" type="date" defaultValue={editing?.announcedDate ?? ''} />
        </Field>
        <Field label="Original team">
          <TeamSelect
            name="originalTeam"
            empty="Choose"
            required
            defaultValue={editing?.originalTeam ?? ''}
          />
        </Field>
        <Field label="Owned by">
          <TeamSelect name="toTeam" empty="Choose" required defaultValue={editing?.toTeam ?? ''} />
        </Field>
        <Field label="Conditions (optional)" className="col-span-full">
          <Input name="note" maxLength={300} defaultValue={editing?.note ?? ''} />
        </Field>
        <div className="col-span-full flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            {editing ? 'Save trade' : 'Add trade'}
          </Button>
          {editing && (
            <Button variant="quiet" onClick={close}>
              Cancel
            </Button>
          )}
        </div>
      </form>
      {unchecked > 0 && (
        <p className="mt-4 text-label text-amber">
          {unchecked} imported {unchecked === 1 ? 'trade needs' : 'trades need'} checking. Confirm
          each one, or fix it.
        </p>
      )}
      <PickList
        empty="No traded picks yet."
        rows={rows.map((row) => ({
          id: row.id,
          round: row.round,
          from: row.originalTeam,
          to: row.toTeam,
          detail: [row.announcedDate, row.checked && row.note].filter(Boolean).join(', '),
          name: `${row.originalTeam} round ${row.round}`,
          onConfirm: row.checked ? undefined : () => confirm(row),
          onEdit: () => setEditing(row.checked ? row : { ...row, note: null }),
          onDelete: () => send('DELETE', 'traded-picks', { id: row.id }, 'Trade removed.'),
        }))}
        busy={busy}
      />
    </section>
  );
}

function Extras({ rows, send, busy }: { rows: ExtraPickRow[]; send: Send; busy: boolean }) {
  const [editing, setEditing] = useState<ExtraPickRow | null>(null);
  const [round, setRound] = useState(3);
  const [formKey, setFormKey] = useState(0);
  const nextPlace =
    1 + Math.max(0, ...rows.filter((r) => r.round === round).map((r) => r.positionInRound));

  const close = () => {
    setEditing(null);
    setFormKey((key) => key + 1);
  };
  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await send(
      'POST',
      'compensatory-picks',
      {
        id: editing?.id,
        season: DRAFT_YEAR,
        round,
        positionInRound: Number(form.get('positionInRound')),
        originalTeam: formText(form, 'originalTeam'),
        toTeam: formText(form, 'toTeam') || null,
        kind: formText(form, 'kind'),
        note: formText(form, 'note'),
      },
      'Extra pick saved.',
    );
    if (saved) close();
  };

  return (
    <section aria-labelledby="extras-heading">
      <h2 id="extras-heading" className="font-display text-heading font-bold">
        Compensatory picks
      </h2>
      <p className="mt-2 max-w-prose text-label text-secondary">
        Extra picks the league adds to the end of rounds 3 to 7, usually announced in March.
      </p>
      <form
        key={`${formKey}-${editing?.id}-${round}-${nextPlace}`}
        onSubmit={save}
        aria-label={editing ? 'Edit compensatory pick' : 'Add a compensatory pick'}
        className="mt-4 grid grid-cols-2 gap-3 rounded-sm border border-border bg-surface p-4 sm:grid-cols-4"
      >
        <Field label="Round">
          <Select value={round} onChange={(event) => setRound(Number(event.target.value))}>
            {ROUNDS.slice(2).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
        </Field>
        <Field label="Place in extras">
          <Input
            name="positionInRound"
            type="number"
            min={1}
            max={40}
            required
            defaultValue={editing?.round === round ? editing.positionInRound : nextPlace}
          />
        </Field>
        <Field label="Type" className="col-span-2">
          <Select name="kind" defaultValue={editing?.kind ?? 'compensatory'}>
            <option value="compensatory">Compensatory</option>
            <option value="resolution">Special (minority hire)</option>
          </Select>
        </Field>
        <Field label="Awarded to" className="col-span-2">
          <TeamSelect
            name="originalTeam"
            empty="Choose"
            required
            defaultValue={editing?.originalTeam ?? ''}
          />
        </Field>
        <Field label="Owned by" className="col-span-2">
          <TeamSelect name="toTeam" empty="Same team" defaultValue={editing?.toTeam ?? ''} />
        </Field>
        <Field label="Note (optional)" className="col-span-full">
          <Input name="note" maxLength={300} defaultValue={editing?.note ?? ''} />
        </Field>
        <div className="col-span-full flex gap-2">
          <Button type="submit" variant="primary" disabled={busy}>
            {editing ? 'Save pick' : 'Add pick'}
          </Button>
          {editing && (
            <Button variant="quiet" onClick={close}>
              Cancel
            </Button>
          )}
        </div>
      </form>
      <PickList
        empty="No compensatory picks yet."
        rows={rows.map((row) => ({
          id: row.id,
          round: row.round,
          from: row.originalTeam,
          to: row.toTeam,
          detail: [`Place ${row.positionInRound}`, row.kind === 'resolution' && 'Special', row.note]
            .filter(Boolean)
            .join(', '),
          name: `${row.originalTeam} round ${row.round} place ${row.positionInRound}`,
          onEdit: () => {
            setEditing(row);
            setRound(row.round);
          },
          onDelete: () => send('DELETE', 'compensatory-picks', { id: row.id }, 'Pick removed.'),
        }))}
        busy={busy}
      />
    </section>
  );
}

interface PickListRow {
  id: number;
  round: number;
  from: TradedPickRow['originalTeam'];
  to: TradedPickRow['toTeam'] | null;
  detail: string;
  /** Names the row in button labels. */
  name: string;
  onConfirm?: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function PickList({ rows, empty, busy }: { rows: PickListRow[]; empty: string; busy: boolean }) {
  // Removing takes two clicks, because there is no undo.
  const [removing, setRemoving] = useState<number | null>(null);
  if (rows.length === 0) return <p className="mt-4 text-label text-secondary">{empty}</p>;
  return (
    <ul className="mt-4 border-t border-border">
      {rows.map((row) => (
        <li
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-x-4 border-b border-border py-1.5"
        >
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="w-7 font-mono text-data text-secondary">R{row.round}</span>
            <TeamBadge code={row.from} />
            {row.to && (
              <>
                <span className="text-label text-secondary">to</span>
                <TeamBadge code={row.to} />
              </>
            )}
            <span className="text-label text-secondary">{row.detail}</span>
          </span>
          <span className="ml-auto flex">
            {row.onConfirm && (
              <Button
                variant="quiet"
                className="px-3 text-amber!"
                disabled={busy}
                aria-label={`Confirm ${row.name}`}
                onClick={row.onConfirm}
              >
                Confirm
              </Button>
            )}
            <Button
              variant="quiet"
              className="px-3"
              disabled={busy}
              aria-label={`Edit ${row.name}`}
              onClick={row.onEdit}
            >
              Edit
            </Button>
            <Button
              variant="quiet"
              className={`px-3 ${removing === row.id ? 'text-red!' : ''}`}
              disabled={busy}
              aria-label={`${removing === row.id ? 'Really remove' : 'Remove'} ${row.name}`}
              onBlur={() => setRemoving(null)}
              onClick={() => (removing === row.id ? row.onDelete() : setRemoving(row.id))}
            >
              {removing === row.id ? 'Really?' : 'Remove'}
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}
