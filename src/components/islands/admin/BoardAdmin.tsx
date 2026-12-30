import { useDeferredValue, useMemo, useState, type SubmitEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { PositionPill } from '@/components/ui/PositionPill';
import type { ProspectRow } from '@/lib/admin/types';
import { POSITIONS } from '@/lib/draft/display';
import { callAdmin, useSave } from './api';
import { StatusLine } from './StatusLine';

type Save = (work: () => Promise<string>) => Promise<boolean>;

export function BoardAdmin({ initial }: { initial: ProspectRow[] }) {
  const [prospects, setProspects] = useState(initial);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const { busy, status, run } = useSave();
  const search = useDeferredValue(query.trim().toLowerCase());

  const shown = useMemo(
    () =>
      prospects.filter(
        (p) =>
          (!position || p.position === position) &&
          `${p.fullName} ${p.school}`.toLowerCase().includes(search),
      ),
    [prospects, position, search],
  );
  const placeholders = prospects.filter((p) => p.isPlaceholder).length;
  const active = prospects.filter((p) => p.isActive).length;

  const save: Save = (work) =>
    run(async () => {
      const message = await work();
      const fresh = await callAdmin<{ prospects: ProspectRow[] }>('GET', 'prospects');
      setProspects(fresh.prospects);
      return message;
    });
  const move = (prospect: ProspectRow, rank: number) =>
    save(async () => {
      await callAdmin('POST', 'prospects/move', { id: prospect.id, rank });
      return `${prospect.fullName} is now number ${Math.min(rank, active)}.`;
    });

  return (
    <>
      {placeholders > 0 && (
        <p className="mb-6 max-w-prose border-l-2 border-amber pl-4 text-label">
          {placeholders} of {prospects.length} rows are placeholders, not real players. Import your
          board to replace them.
        </p>
      )}
      <div className="grid grid-cols-2 items-end gap-3 sm:flex">
        <Field label="Search" className="col-span-2 sm:w-72">
          <Input
            type="search"
            placeholder="Name or school"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </Field>
        <Field label="Position" className="sm:w-32">
          <Select value={position} onChange={(event) => setPosition(event.target.value)}>
            <option value="">All</option>
            {POSITIONS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        <Button
          className="sm:ml-auto"
          aria-expanded={importing}
          onClick={() => setImporting(!importing)}
        >
          Import CSV
        </Button>
      </div>
      {importing && (
        <ImportForm
          save={save}
          busy={busy}
          hasPlaceholders={placeholders > 0}
          onDone={() => setImporting(false)}
        />
      )}
      <StatusLine status={status} className="sticky top-0 z-1 min-h-10 bg-canvas py-2" />
      {shown.length === 0 ? (
        <p className="border-t border-border py-6 text-secondary">
          {prospects.length === 0
            ? 'The board is empty. Import a CSV to start.'
            : 'No prospects match that search.'}
        </p>
      ) : (
        <ul className="border-t border-border">
          {shown.map((prospect) => (
            <li
              key={prospect.id}
              className="border-b border-border [contain-intrinsic-size:auto_3.75rem] [content-visibility:auto]"
            >
              <ProspectLine
                // A new rank resets the number box to what was saved.
                key={prospect.rank}
                prospect={prospect}
                last={active}
                busy={busy}
                open={editing === prospect.id}
                onMove={(rank) => move(prospect, rank)}
                onToggle={() => setEditing(editing === prospect.id ? null : prospect.id)}
              />
              {editing === prospect.id && (
                <EditForm
                  prospect={prospect}
                  save={save}
                  busy={busy}
                  onDone={() => setEditing(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface ProspectLineProps {
  prospect: ProspectRow;
  last: number;
  busy: boolean;
  open: boolean;
  onMove: (rank: number) => void;
  onToggle: () => void;
}

function ProspectLine({ prospect, last, busy, open, onMove, onToggle }: ProspectLineProps) {
  const { rank, fullName, school, position, positionalRank, blurb, isActive } = prospect;
  const [draft, setDraft] = useState(String(rank ?? ''));
  const submit = () => {
    const next = Number(draft);
    if (Number.isInteger(next) && next >= 1 && next <= 1000 && next !== rank) onMove(next);
    else setDraft(String(rank ?? ''));
  };
  return (
    <div className="flex items-center gap-x-2 py-1.5 sm:gap-x-3">
      {isActive && rank !== null ? (
        <>
          <input
            aria-label={`Rank of ${fullName}`}
            className="min-h-11 w-13 shrink-0 rounded-sm border border-border bg-surface text-center font-mono text-data tabular-nums transition-colors hover:border-secondary"
            inputMode="numeric"
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={submit}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          />
          {/* Phones have no room for arrows. Typing a rank does the same job. */}
          <span className="hidden gap-x-3 sm:flex">
            <Button
              variant="quiet"
              className="px-0 font-mono"
              disabled={busy || rank === 1}
              aria-label={`Move ${fullName} up`}
              onClick={() => onMove(rank - 1)}
            >
              ↑
            </Button>
            <Button
              variant="quiet"
              className="px-0 font-mono"
              disabled={busy || rank === last}
              aria-label={`Move ${fullName} down`}
              onClick={() => onMove(rank + 1)}
            >
              ↓
            </Button>
          </span>
        </>
      ) : (
        <span className="w-13 shrink-0 text-center text-label text-secondary sm:w-41">Hidden</span>
      )}
      <PositionPill position={position} />
      <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-x-3">
        <p className="truncate font-medium sm:shrink-0">{fullName}</p>
        <p className="truncate text-label text-secondary">
          {school}
          {positionalRank !== null && `, ${position} ${positionalRank}`}
          {blurb && <span className="hidden lg:inline">. {blurb}</span>}
        </p>
      </div>
      <Button
        variant="quiet"
        className="px-3"
        aria-expanded={open}
        aria-label={`Edit ${fullName}`}
        onClick={onToggle}
      >
        {open ? 'Close' : 'Edit'}
      </Button>
    </div>
  );
}

interface FormProps {
  save: Save;
  busy: boolean;
  onDone: () => void;
}

function EditForm({ prospect, save, busy, onDone }: FormProps & { prospect: ProspectRow }) {
  const path = `prospects/${prospect.id}`;
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name)).trim();
    const changes = {
      ...(text('fullName') !== prospect.fullName && { fullName: text('fullName') }),
      ...(text('position') !== prospect.position && { position: text('position') }),
      ...(text('school') !== prospect.school && { school: text('school') }),
      ...(text('blurb') !== (prospect.blurb ?? '') && { blurb: text('blurb') }),
    };
    if (Object.keys(changes).length === 0) return onDone();
    const saved = await save(async () => {
      await callAdmin('PATCH', path, changes);
      return `${text('fullName')} saved.`;
    });
    if (saved) onDone();
  };
  const toggleActive = async () => {
    const isActive = !prospect.isActive;
    const saved = await save(async () => {
      await callAdmin('PATCH', path, { isActive });
      return isActive
        ? `${prospect.fullName} is back at the end of the board.`
        : `${prospect.fullName} is hidden from the board.`;
    });
    if (saved) onDone();
  };
  return (
    <form
      onSubmit={submit}
      aria-label={`Edit ${prospect.fullName}`}
      className="mb-3 grid grid-cols-2 gap-3 rounded-sm border border-border bg-surface p-4 sm:grid-cols-6"
    >
      <Field label="Name" className="col-span-2 sm:col-span-3">
        <Input name="fullName" required maxLength={80} defaultValue={prospect.fullName} />
      </Field>
      <Field label="Position" className="sm:col-span-1">
        <Select name="position" defaultValue={prospect.position}>
          {POSITIONS.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
      </Field>
      <Field label="School" className="sm:col-span-2">
        <Input name="school" required maxLength={80} defaultValue={prospect.school} />
      </Field>
      <Field label="Scouting blurb" className="col-span-full">
        <Textarea name="blurb" rows={3} maxLength={1000} defaultValue={prospect.blurb ?? ''} />
      </Field>
      <div className="col-span-full flex flex-wrap gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          Save prospect
        </Button>
        <Button variant="quiet" disabled={busy} onClick={toggleActive}>
          {prospect.isActive ? 'Hide from board' : 'Restore to board'}
        </Button>
      </div>
    </form>
  );
}

function ImportForm({
  save,
  busy,
  onDone,
  hasPlaceholders,
}: FormProps & { hasPlaceholders: boolean }) {
  const [csv, setCsv] = useState('');
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const removePlaceholders = new FormData(event.currentTarget).has('removePlaceholders');
    const saved = await save(async () => {
      const { imported } = await callAdmin<{ imported: number }>('POST', 'prospects/import', {
        csv,
        removePlaceholders,
      });
      return `${imported} prospects imported.`;
    });
    if (saved) onDone();
  };
  return (
    <form
      onSubmit={submit}
      aria-label="Import a board"
      className="mt-4 space-y-4 rounded-sm border border-border bg-surface p-4"
    >
      <p className="max-w-prose text-label text-secondary">
        The first line names the columns: rank, name, position, school, class, height, weight,
        forty, blurb. Only name, position and school are required. A player already on the board
        with the same name and school is updated.
      </p>
      <Field label="CSV file">
        <input
          type="file"
          accept=".csv,text/csv"
          className="block min-h-11 w-full text-label text-secondary file:mr-4 file:min-h-11 file:rounded-sm file:border file:border-solid file:border-border-strong file:bg-elevated file:px-4 file:font-semibold file:text-primary"
          onChange={async (event) => setCsv((await event.target.files?.[0]?.text()) ?? '')}
        />
      </Field>
      <Field label="Or paste it here">
        <Textarea
          rows={6}
          value={csv}
          spellCheck={false}
          className="font-mono text-data"
          placeholder={'rank,name,position,school\n1,Player Name,QB,School'}
          onChange={(event) => setCsv(event.target.value)}
        />
      </Field>
      {hasPlaceholders && (
        <label className="flex min-h-11 items-center gap-3 text-label">
          <input
            type="checkbox"
            name="removePlaceholders"
            defaultChecked
            className="size-5 accent-emerald"
          />
          Remove the placeholder rows
        </label>
      )}
      <Button type="submit" variant="primary" disabled={busy || !csv.trim()}>
        Import board
      </Button>
    </form>
  );
}
