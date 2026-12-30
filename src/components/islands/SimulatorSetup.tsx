import { useState } from 'react';
import { Field, Input } from '@/components/ui/Field';
import { PositionPill } from '@/components/ui/PositionPill';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { DEFAULT_NEED, NEED_LABELS, NEED_POSITIONS } from '@/lib/draft/needs';
import { getTeam, TEAMS, type TeamCode } from '@/lib/draft/teams';
import { settingsQuery } from '@/lib/simulator/settings';
import {
  CHAOS_LEVELS,
  SPEEDS,
  type MockSettings,
  type SimTeam,
  type Speed,
} from '@/lib/simulator/types';

const DIVISIONS = [...new Set(TEAMS.map((team) => `${team.conference} ${team.division}`))];
const CHAOS_COPY = {
  realistic: { label: 'Realistic', help: 'Teams stick close to the board and their needs.' },
  balanced: { label: 'Balanced', help: 'A few surprises every round.' },
  wild: { label: 'Wild', help: 'Big reaches, long slides and plenty of trade calls.' },
};
const SPEED_LABELS: Record<Speed, string> = {
  slow: 'Slow',
  normal: 'Normal',
  fast: 'Fast',
  instant: 'Instant',
};

function Choices<T extends string | number>(props: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-label font-medium text-secondary">{props.legend}</legend>
      <div className="flex">
        {props.options.map(({ value, label }) => (
          <label
            key={value}
            className="-ml-px flex min-h-11 flex-1 cursor-pointer items-center justify-center border border-border-strong text-label font-semibold transition-colors first:ml-0 first:rounded-l-sm last:rounded-r-sm hover:bg-hover has-checked:z-1 has-checked:border-cyan has-checked:bg-elevated has-checked:text-cyan has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan"
          >
            <input
              type="radio"
              name={props.name}
              className="sr-only"
              checked={value === props.value}
              onChange={() => props.onChange(value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface SimulatorSetupProps {
  teams: SimTeam[];
  /** Overall numbers of each team's picks, by round. */
  picks: Partial<Record<TeamCode, { round: number; overall: number }[]>>;
  initial: MockSettings | null;
}

export function SimulatorSetup({ teams, picks, initial }: SimulatorSetupProps) {
  const [selected, setSelected] = useState<TeamCode[]>(initial?.teams ?? []);
  const [rounds, setRounds] = useState(initial?.rounds ?? 3);
  const [chaos, setChaos] = useState<MockSettings['chaos']>(initial?.chaos ?? 'balanced');
  const [speed, setSpeed] = useState<Speed>(initial?.speed ?? 'normal');
  const [needs, setNeeds] = useState<MockSettings['needs']>(initial?.needs ?? {});
  const [cap, setCap] = useState<Partial<Record<TeamCode, string>>>(
    Object.fromEntries(Object.entries(initial?.cap ?? {}).map(([k, v]) => [k, String(v)])),
  );

  const inRounds = (code: TeamCode) => (picks[code] ?? []).filter((p) => p.round <= rounds);
  const withoutPicks = selected.filter((code) => inRounds(code).length === 0);
  const toggle = (code: TeamCode) =>
    setSelected(selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code]);

  const capNumbers = Object.fromEntries(
    Object.entries(cap).flatMap(([code, raw]) => {
      const amount = Number(raw);
      return raw.trim() && Number.isFinite(amount) && Math.abs(amount) <= 500
        ? [[code, amount]]
        : [];
    }),
  );
  const href = `/simulator/draft?${settingsQuery({ teams: selected, rounds, chaos, speed, needs, cap: capNumbers })}`;
  const blocked =
    selected.length === 0
      ? 'Choose a team to start'
      : withoutPicks.length === selected.length
        ? 'Add rounds or another team to start'
        : null;

  return (
    <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section aria-labelledby="teams-heading">
        <h2 id="teams-heading" className="font-display text-heading font-semibold">
          Your teams
        </h2>
        <p className="mt-1 text-label text-secondary">
          Choose one, or several to run them all yourself.
        </p>
        <div className="mt-5 grid gap-x-8 gap-y-6 md:grid-cols-2">
          {DIVISIONS.map((division) => (
            <div key={division} role="group" aria-label={division}>
              <h3 className="mb-2 text-label font-semibold">{division}</h3>
              <ul className="border-t border-border">
                {TEAMS.filter((t) => `${t.conference} ${t.division}` === division).map((team) => {
                  const first = picks[team.code]?.[0];
                  return (
                    <li key={team.code} className="border-b border-border">
                      <button
                        type="button"
                        aria-pressed={selected.includes(team.code)}
                        onClick={() => toggle(team.code)}
                        className="group flex min-h-12 w-full items-center gap-3 px-2 text-left transition-colors hover:bg-elevated aria-pressed:bg-elevated"
                      >
                        <TeamBadge code={team.code} />
                        <span className="min-w-0 flex-1 truncate font-medium group-aria-pressed:font-semibold">
                          {team.city} {team.name}
                        </span>
                        <span className="text-label text-secondary group-aria-pressed:hidden">
                          {first ? `Pick ${first.overall}` : 'No picks'}
                        </span>
                        <span className="hidden text-label font-semibold text-cyan group-aria-pressed:inline">
                          Yours
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <div className="lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col lg:self-start">
        <h2 className="font-display text-heading font-semibold">Draft settings</h2>
        <div className="mt-4 grid gap-6 lg:-mx-1 lg:min-h-0 lg:overflow-y-auto lg:p-1">
          <Choices
            legend="Rounds"
            name="rounds"
            options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
            value={rounds}
            onChange={setRounds}
          />
          <Choices
            legend="Speed of other teams' picks"
            name="speed"
            options={SPEEDS.map((value) => ({ value, label: SPEED_LABELS[value] }))}
            value={speed}
            onChange={setSpeed}
          />
          <div>
            <label htmlFor="chaos" className="flex justify-between text-label font-medium">
              <span className="text-secondary">Chaos</span>
              <span aria-hidden="true">{CHAOS_COPY[chaos].label}</span>
            </label>
            <input
              id="chaos"
              type="range"
              min={0}
              max={CHAOS_LEVELS.length - 1}
              value={CHAOS_LEVELS.indexOf(chaos)}
              aria-valuetext={CHAOS_COPY[chaos].label}
              aria-describedby="chaos-help"
              onChange={(event) => setChaos(CHAOS_LEVELS[Number(event.target.value)]!)}
              className="h-11 w-full cursor-pointer accent-cyan"
            />
            <p id="chaos-help" className="text-label text-secondary">
              {CHAOS_COPY[chaos].help}
            </p>
          </div>

          {selected.length > 0 && (
            <div>
              <h3 className="text-label font-medium text-secondary">Needs and cap space</h3>
              <div className="mt-1.5 border-t border-border">
                {selected.map((code) => {
                  const team = teams.find((t) => t.code === code)!;
                  return (
                    <details key={code} className="group border-b border-border">
                      <summary className="flex min-h-12 cursor-pointer items-center gap-3 px-1 text-label font-medium">
                        <TeamBadge code={code} />
                        Adjust the {getTeam(code).name}
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 12 12"
                          className="ml-auto size-3 fill-none stroke-secondary stroke-2 transition-transform group-open:rotate-180"
                        >
                          <path d="M2 4l4 4 4-4" />
                        </svg>
                      </summary>
                      <div className="grid gap-1 px-1 pt-1 pb-4">
                        {NEED_POSITIONS.map((position) => {
                          const usual = team.needs[position] ?? DEFAULT_NEED;
                          const level = needs[code]?.[position] ?? usual;
                          return (
                            <label
                              key={position}
                              className="grid grid-cols-[3.5rem_1fr_4rem] items-center gap-3"
                            >
                              <PositionPill position={position} />
                              <input
                                type="range"
                                min={1}
                                max={5}
                                value={level}
                                aria-valuetext={NEED_LABELS[level - 1]}
                                onChange={(event) => {
                                  const next = { ...needs[code] };
                                  const value = Number(event.target.value);
                                  if (value === usual) delete next[position];
                                  else next[position] = value;
                                  setNeeds({ ...needs, [code]: next });
                                }}
                                className="h-11 w-full min-w-0 cursor-pointer accent-cyan"
                              />
                              <span aria-hidden="true" className="text-label">
                                {NEED_LABELS[level - 1]}
                              </span>
                            </label>
                          );
                        })}
                        <Field label="Cap space, in millions of dollars" className="mt-2">
                          <Input
                            type="number"
                            step="0.1"
                            min={-500}
                            max={500}
                            placeholder={
                              team.capSpaceM === null ? 'Not set' : String(team.capSpaceM)
                            }
                            value={cap[code] ?? ''}
                            onChange={(event) => setCap({ ...cap, [code]: event.target.value })}
                          />
                        </Field>
                        <p className="text-label text-secondary">
                          Cap space is for reference. It does not change picks or grades.
                        </p>
                      </div>
                    </details>
                  );
                })}
              </div>
            </div>
          )}
          {withoutPicks.length > 0 && (
            <p role="status" className="text-label text-amber">
              {withoutPicks.join(', ')} {withoutPicks.length === 1 ? 'has' : 'have'} no picks in{' '}
              {rounds === 1 ? 'round 1' : `rounds 1 to ${rounds}`}.
            </p>
          )}
        </div>
        <div className="sticky bottom-0 -mx-5 mt-6 border-t border-border-strong bg-canvas px-5 py-3 sm:mx-0 sm:px-0 lg:mt-3 lg:border-t-0">
          {blocked ? (
            <button
              type="button"
              disabled
              className="min-h-12 w-full rounded-sm border border-border bg-surface px-6 font-semibold text-secondary"
            >
              {blocked}
            </button>
          ) : (
            <a
              href={href}
              className="flex min-h-12 w-full items-center justify-center rounded-sm border border-emerald bg-emerald px-6 font-semibold text-canvas transition-colors hover:border-primary hover:bg-primary"
            >
              Start mock draft
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
