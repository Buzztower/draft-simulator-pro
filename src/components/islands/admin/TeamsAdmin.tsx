import { useState } from 'react';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { NEED_POSITIONS, type NeedPosition, type TeamBaselineRow } from '@/lib/admin/types';
import { getTeam } from '@/lib/draft/teams';
import { callAdmin, useSave } from './api';
import { StatusLine } from './StatusLine';

const cell =
  'min-h-11 w-full min-w-0 rounded-sm border border-border bg-surface text-center font-mono text-data tabular-nums transition-colors hover:border-secondary lg:min-h-9';

const LEVELS = [1, 2, 3, 4, 5];
const levelTone = (level: number | undefined) =>
  level === 5 ? 'text-amber border-amber/60' : level === 4 ? 'text-primary' : 'text-secondary';

export function TeamsAdmin({ initial }: { initial: TeamBaselineRow[] }) {
  if (initial.length === 0) {
    return <p className="text-secondary">No teams yet. Run seed_2027_baseline first.</p>;
  }
  return (
    <>
      <p className="max-w-prose text-label text-secondary">
        Needs run from 1 (set) to 5 (urgent). The starting numbers are estimates from snap counts
        and past production, so correct them freely. Cap space is in millions. Every change saves by
        itself.
      </p>
      <div
        aria-hidden="true"
        className="sticky top-0 z-1 mt-6 hidden gap-2 border-b border-border-strong bg-canvas py-2 text-center font-mono text-data text-secondary lg:grid lg:grid-cols-[13rem_6.5rem_repeat(11,minmax(0,1fr))_4.5rem]"
      >
        <span className="text-left">Team</span>
        <span>Cap $M</span>
        {NEED_POSITIONS.map((position) => (
          <span key={position}>{position}</span>
        ))}
      </div>
      <ul className="mt-6 border-t border-border lg:mt-0 lg:border-t-0">
        {initial.map((team) => (
          <TeamRow key={team.code} team={team} />
        ))}
      </ul>
    </>
  );
}

function TeamRow({ team }: { team: TeamBaselineRow }) {
  const [needs, setNeeds] = useState(team.needs);
  const [savedCap, setSavedCap] = useState(team.capSpaceM);
  const [cap, setCap] = useState(team.capSpaceM?.toString() ?? '');
  const { busy, status, run } = useSave();
  const { name } = getTeam(team.code);
  const parsedCap = cap.trim() === '' ? null : Number(cap);
  const capIsValid =
    parsedCap === null || (Number.isFinite(parsedCap) && Math.abs(parsedCap) <= 500);

  const save = (edit: object) =>
    run(async () => {
      await callAdmin('PATCH', `teams/${team.code}`, edit);
      return 'Saved';
    });

  const changeNeed = async (position: NeedPosition, raw: string) => {
    const before = needs;
    const next = { ...needs };
    if (raw) next[position] = Number(raw);
    else delete next[position];
    setNeeds(next);
    if (!(await save({ needs: next }))) setNeeds(before);
  };
  const saveCap = async () => {
    if (!capIsValid || parsedCap === savedCap) return;
    if (await save({ capSpaceM: parsedCap })) setSavedCap(parsedCap);
  };

  return (
    <li className="grid grid-cols-4 items-center gap-2 border-b border-border py-4 sm:grid-cols-6 lg:grid-cols-[13rem_6.5rem_repeat(11,minmax(0,1fr))_4.5rem] lg:py-1.5">
      <span className="col-span-2 sm:col-span-4 lg:col-span-1">
        <TeamBadge code={team.code} showName />
      </span>
      <label className="col-span-2 flex items-center gap-2 lg:col-span-1">
        <span className="text-label whitespace-nowrap text-secondary lg:sr-only">
          Cap $M<span className="sr-only"> for {name}</span>
        </span>
        <input
          className={`${cell} px-2 text-right! ${capIsValid ? '' : 'border-red'}`}
          inputMode="decimal"
          placeholder="Not set"
          value={cap}
          aria-invalid={!capIsValid}
          onChange={(event) => setCap(event.target.value)}
          onBlur={saveCap}
          onKeyDown={(event) => event.key === 'Enter' && saveCap()}
        />
      </label>
      {NEED_POSITIONS.map((position) => (
        <label key={position}>
          <span className="mb-1 block text-center font-mono text-data text-secondary lg:sr-only">
            <span className="sr-only">{name} </span>
            {position}
          </span>
          <select
            className={`${cell} appearance-none [text-align-last:center] ${levelTone(needs[position])}`}
            value={needs[position] ?? ''}
            disabled={busy}
            onChange={(event) => changeNeed(position, event.target.value)}
          >
            <option value="">-</option>
            {LEVELS.map((level) => (
              <option key={level}>{level}</option>
            ))}
          </select>
        </label>
      ))}
      <StatusLine status={status} className="col-span-full lg:col-span-1" />
    </li>
  );
}
