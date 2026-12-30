import type { ReactNode } from 'react';
import { gradeTone, valueDelta } from '@/lib/draft/display';
import { getTeam } from '@/lib/draft/teams';
import { letterFor } from '@/lib/engine/gradeMock';
import { assetLabel, sideValue, type MockReport, type ReportPick } from '@/lib/simulator/report';
import { GradeBadge } from './GradeBadge';
import { PositionPill } from './PositionPill';
import { TeamBadge } from './TeamBadge';
import { toneFill, toneText } from './tones';

function reportTitle({ teams, draftYear }: MockReport): string {
  const [first] = teams;
  const who =
    teams.length === 1
      ? `${getTeam(first!).city} ${getTeam(first!).name}`
      : teams.length === 32
        ? 'All 32 teams'
        : `${teams.length} teams`;
  return `${who}, ${draftYear} mock draft`;
}

function UserPick({ pick, showTeam }: { pick: ReportPick; showTeam: boolean }) {
  const delta = valueDelta(pick.overall, pick.rank);
  return (
    <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-border py-4">
      <p className="text-center">
        <span className="block font-display text-5xl leading-none font-bold">{pick.overall}</span>
        <span className="mt-1 block text-label text-secondary">Rd {pick.round}</span>
      </p>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-display text-2xl leading-none font-semibold">{pick.name}</span>
          <PositionPill position={pick.position} />
          <span className="text-label text-secondary">{pick.school}</span>
          {showTeam && <TeamBadge code={pick.team} />}
        </p>
        <p className="mt-1 text-label text-secondary">
          <span className={`mr-2 font-mono text-data ${toneText[delta.tone]}`}>{delta.label}</span>
          {pick.grade?.note}
        </p>
      </div>
      {pick.grade && <GradeBadge grade={pick.grade.letter} />}
    </li>
  );
}

/** The end of a mock. No browser code, so /mock pages render it as plain HTML. */
export function MockReportView({ report, actions }: { report: MockReport; actions?: ReactNode }) {
  const { overall, teams, picks, trades } = report;
  const mine = picks.filter((pick) => pick.grade);
  return (
    <article>
      <header className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-6">
          {overall && <GradeBadge grade={overall.letter} size="xl" />}
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="font-display text-5xl leading-[0.95] font-bold text-balance sm:text-display">
              {reportTitle(report)}
            </h1>
            <p className="mt-3 text-lg text-secondary">
              {overall ? `${overall.score.toFixed(1)} out of 100` : 'No picks to grade'} over{' '}
              {report.rounds} {report.rounds === 1 ? 'round' : 'rounds'}
            </p>
          </div>
          {actions && <div className="w-full">{actions}</div>}
        </div>
        {overall && (
          <section aria-labelledby="breakdown-heading">
            <h2 id="breakdown-heading" className="font-display text-heading font-semibold">
              How the grade adds up
            </h2>
            <dl className="mt-4 grid gap-4">
              {overall.breakdown.map(({ label, score, weight }) => (
                <div
                  key={label}
                  className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 text-label"
                >
                  <dt className="font-medium">
                    {label} <span className="font-normal text-secondary">{weight}%</span>
                  </dt>
                  <dd className="font-mono text-data tabular-nums">{score.toFixed(1)}</dd>
                  <span aria-hidden="true" className="col-span-2 mt-1.5 h-2 bg-elevated">
                    <span
                      className={`block h-full ${toneFill[gradeTone(letterFor(score))]}`}
                      style={{ width: `${score}%` }}
                    />
                  </span>
                </div>
              ))}
            </dl>
          </section>
        )}
      </header>

      <div className="mt-12 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="picks-heading">
          <h2 id="picks-heading" className="font-display text-heading font-semibold">
            Your picks
          </h2>
          {mine.length > 0 ? (
            <ol className="mt-3 border-t border-border">
              {mine.map((pick) => (
                <UserPick key={pick.overall} pick={pick} showTeam={teams.length > 1} />
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-secondary">You traded away every pick in this mock.</p>
          )}
        </section>

        <div className="grid content-start gap-10">
          {report.teamGrades.length > 1 && (
            <section aria-labelledby="teams-heading">
              <h2 id="teams-heading" className="font-display text-heading font-semibold">
                By team
              </h2>
              <ul className="mt-3 border-t border-border">
                {report.teamGrades.map(({ team, score, letter }) => (
                  <li
                    key={team}
                    className="flex items-center justify-between border-b border-border py-2"
                  >
                    <TeamBadge code={team} showName />
                    <span className="font-mono text-data tabular-nums">
                      {letter} {score.toFixed(1)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="trades-heading">
            <h2 id="trades-heading" className="font-display text-heading font-semibold">
              Trades
            </h2>
            {trades.length === 0 ? (
              <p className="mt-2 text-label text-secondary">No trades in this mock.</p>
            ) : (
              <ul className="mt-3 border-t border-border">
                {trades.map((trade, index) => {
                  const net = sideValue(trade.cpuSends) - sideValue(trade.userSends);
                  return (
                    <li key={index} className="border-b border-border py-3 text-label">
                      <p className="flex items-center justify-between gap-3 font-medium">
                        <span>
                          {trade.userTeam} with {trade.cpuTeam}, at pick {trade.atPick}
                        </span>
                        <span className="font-mono text-data tabular-nums">
                          {net > 0 ? '+' : net < 0 ? '\u2212' : ''}
                          {Math.abs(net)}
                        </span>
                      </p>
                      <p className="mt-1 text-secondary">
                        Sent {trade.userSends.map((a) => assetLabel(a, trade.userTeam)).join(', ')}
                      </p>
                      <p className="text-secondary">
                        Got {trade.cpuSends.map((a) => assetLabel(a, trade.cpuTeam)).join(', ')}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>

      <details className="mt-10 border-y border-border">
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
          All {picks.length} picks
        </summary>
        <ol className="gap-x-10 pb-6 sm:columns-2 lg:columns-3">
          {picks.map((pick) => (
            <li
              key={pick.overall}
              className="flex min-h-10 break-inside-avoid items-center gap-3 border-b border-border text-label"
            >
              <span className="w-8 text-right font-mono text-data text-secondary tabular-nums">
                {pick.overall}
              </span>
              <TeamBadge code={pick.team} />
              <span
                className={`min-w-0 flex-1 truncate ${pick.grade ? 'font-semibold' : 'text-secondary'}`}
              >
                {pick.name}
              </span>
              <span className="font-mono text-data text-secondary">{pick.position}</span>
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
