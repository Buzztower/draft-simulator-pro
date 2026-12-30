import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ClockTimer } from '@/components/ui/ClockTimer';
import { DraftBoardShell, type DraftView } from '@/components/ui/DraftBoardShell';
import { PickCard, type PickedPlayer } from '@/components/ui/PickCard';
import { PositionPill } from '@/components/ui/PositionPill';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { TradeBalanceMeter } from '@/components/ui/TradeBalanceMeter';
import type { Position } from '@/lib/draft/display';
import { SAMPLE_PICKS, SAMPLE_PROSPECTS, SAMPLE_USER_TEAM } from '@/lib/draft/sample';

const NEEDS: { position: Position; priority: string }[] = [
  { position: 'EDGE', priority: 'High' },
  { position: 'CB', priority: 'High' },
  { position: 'OT', priority: 'Medium' },
];

/** Layout preview on sample data. The real draft room arrives with the simulator. */
export function DraftRoomPreview({ initialView = 'Prospects' }: { initialView?: DraftView }) {
  const [view, setView] = useState<DraftView>(initialView);
  const [target, setTarget] = useState<PickedPlayer>(SAMPLE_PROSPECTS[0]!);
  const [drafted, setDrafted] = useState<PickedPlayer>();

  const userPick = SAMPLE_PICKS.find((pick) => pick.team === SAMPLE_USER_TEAM)!;
  const available = SAMPLE_PROSPECTS.filter((prospect) => prospect !== drafted);
  const lastName = target.name.split(' ').at(-1);

  const clockBar = (
    <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:gap-8">
      <div className="flex items-center justify-between gap-4 @4xl:flex-1 @4xl:gap-10">
        <div className="flex items-center gap-3">
          <span className="font-display text-4xl leading-none font-bold">{userPick.overall}</span>
          <div>
            <TeamBadge code={SAMPLE_USER_TEAM} />
            <p
              aria-live="polite"
              className={`mt-1 text-label font-semibold ${drafted ? 'text-secondary' : 'text-emerald'}`}
            >
              {drafted ? 'Pick is in' : 'Your pick'}
            </p>
          </div>
        </div>
        <div className="w-40 @4xl:w-auto @4xl:flex-1">
          <ClockTimer seconds={84} total={120} paused={!!drafted} />
        </div>
      </div>
      <div className="flex gap-2 @4xl:ml-auto">
        {drafted ? (
          <Button className="flex-1" onClick={() => setDrafted(undefined)}>
            Undo pick
          </Button>
        ) : (
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => {
              setDrafted(target);
              setTarget(available.find((prospect) => prospect !== target)!);
            }}
          >
            Draft {lastName}
          </Button>
        )}
        <Button variant="trade" className="@4xl:hidden" onClick={() => setView('Trades')}>
          Trade
        </Button>
      </div>
    </div>
  );

  return (
    <DraftBoardShell
      view={view}
      onViewChange={setView}
      clockBar={clockBar}
      panels={{
        Board: (
          <ol className="grid gap-2">
            {SAMPLE_PICKS.map((pick) => (
              <li key={pick.overall}>
                <PickCard
                  {...pick}
                  player={pick === userPick ? drafted : pick.player}
                  onTheClock={pick === userPick && !drafted}
                />
              </li>
            ))}
          </ol>
        ),
        Prospects: (
          <ul className="border-t border-border">
            {available.map((prospect) => (
              <li key={prospect.name} className="border-b border-border">
                <button
                  type="button"
                  aria-pressed={prospect === target}
                  onClick={() => setTarget(prospect)}
                  className="grid min-h-14 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-l-2 border-transparent px-3 text-left -outline-offset-2! transition-colors hover:bg-elevated aria-pressed:border-cyan aria-pressed:bg-elevated"
                >
                  <span className="text-right font-mono text-data text-secondary tabular-nums">
                    {prospect.boardRank}
                  </span>
                  <span className="@4xl:flex @4xl:items-baseline @4xl:gap-4">
                    <span className="block truncate font-semibold @4xl:w-44">{prospect.name}</span>
                    <span className="block truncate text-label text-secondary">
                      {prospect.school}
                    </span>
                  </span>
                  <PositionPill position={prospect.position} />
                </button>
              </li>
            ))}
          </ul>
        ),
        'My Picks': (
          <div className="grid gap-5">
            <div className="grid gap-2">
              <PickCard {...userPick} player={drafted} onTheClock={!drafted} />
              <PickCard overall={38} round={2} pickInRound={6} team={SAMPLE_USER_TEAM} />
            </div>
            <div>
              <h4 className="text-label font-semibold">Team needs</h4>
              <ul className="mt-2 grid gap-2">
                {NEEDS.map((need) => (
                  <li key={need.position} className="flex items-center justify-between">
                    <PositionPill position={need.position} />
                    <span className="text-label text-secondary">{need.priority}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ),
        Trades: (
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-label">Offer for pick 6</p>
              <TeamBadge code="DAL" />
            </div>
            <TradeBalanceMeter youSend={640} youGet={718} />
            <p className="text-label text-secondary">You would get picks 9 and 41.</p>
          </div>
        ),
      }}
    />
  );
}
