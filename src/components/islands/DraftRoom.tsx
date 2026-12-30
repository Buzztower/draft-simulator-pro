import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from '@/components/ui/Button';
import { DraftBoardShell, type DraftView } from '@/components/ui/DraftBoardShell';
import { PickCard } from '@/components/ui/PickCard';
import { PositionPill } from '@/components/ui/PositionPill';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { track } from '@/lib/analytics';
import type { Position } from '@/lib/draft/display';
import { NEED_LABELS } from '@/lib/draft/needs';
import { getTeam, TEAMS } from '@/lib/draft/teams';
import {
  availableProspects,
  draftedPositions,
  type Slot,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { buildConfig } from '@/lib/simulator/replay';
import { assetLabel, buildReport, sideValue } from '@/lib/simulator/report';
import { settingsQuery } from '@/lib/simulator/settings';
import type { MockSettings, SimProspect, SimTeam } from '@/lib/simulator/types';
import { liveNeeds } from './room/format';
import { OfferCard } from './room/OfferCard';
import { ProspectPanel } from './room/ProspectPanel';
import { useMockDraft } from './room/useMockDraft';

const TradeDialog = lazy(() => import('./room/TradeDialog'));
const ProspectDialog = lazy(() => import('./room/ProspectDialog'));
const FinishScreen = lazy(() => import('./room/FinishScreen'));

export interface DraftRoomProps {
  settings: MockSettings;
  teams: SimTeam[];
  slots: Slot[];
  prospects: SimProspect[];
}

const BoardRow = memo(function BoardRow(props: {
  slot: Slot;
  player?: SimProspect;
  onTheClock: boolean;
  mine?: boolean;
}) {
  const { slot, player, onTheClock, mine } = props;
  return (
    <PickCard
      {...slot}
      player={player && { ...player, boardRank: player.rank }}
      onTheClock={onTheClock}
      mine={mine}
    />
  );
});

/** Scrolls its panel, never the page, so the pick on the clock stays in view. */
function FollowClock({ overall, children }: { overall: number; children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const row = list.current?.children[overall - 1] as HTMLElement | undefined;
    const panel = list.current?.parentElement;
    if (row && panel) panel.scrollTop = row.offsetTop - panel.clientHeight / 3;
  }, [overall]);
  return (
    <ol ref={list} className="grid gap-2">
      {children}
    </ol>
  );
}

export function DraftRoom({ settings, teams, slots, prospects }: DraftRoomProps) {
  const config = useMemo(
    () => buildConfig(settings, { teams, slots, prospects }),
    [settings, teams, slots, prospects],
  );
  const [view, setView] = useState<DraftView>('Prospects');
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position | null>(null);
  const [wanted, setWanted] = useState<string>();
  const [details, setDetails] = useState<SimProspect | null>(null);
  const [trading, setTrading] = useState<TradeProposal | null>(null);
  const [tradeNews, setTradeNews] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const room = useMockDraft(
    config,
    settings.speed,
    settingsQuery(settings),
    !!details || !!trading,
  );
  const { draft, slot, usersTurn, offer, nextUserPick, paused, dispatch } = room;

  const byId = useMemo(() => new Map(prospects.map((p) => [p.id, p])), [prospects]);
  const available = useMemo(() => availableProspects(config, draft), [config, draft]);
  const matches = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return available.filter(
      (p) =>
        (!position || p.position === position) &&
        words.every((word) => `${p.name} ${p.school} ${p.position}`.toLowerCase().includes(word)),
    );
  }, [available, search, position]);
  // Falls back to the best match when the player you had marked is drafted or filtered out.
  const target = matches.find((p) => p.id === wanted) ?? matches[0];

  /** The team whose needs and cap are on screen. */
  const team = (usersTurn ? slot!.team : nextUserPick?.team) ?? settings.teams[0]!;
  const needs = liveNeeds(config.needs[team], draftedPositions(config, draft, team));
  const topNeeds = useMemo(
    () => new Set<Position>(needs.filter((need) => need.level >= 4).map((need) => need.position)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- needs only change with these
    [config, draft, team],
  );
  const cap = settings.cap[team] ?? teams.find((t) => t.code === team)?.capSpaceM ?? null;
  const canTrade = !!slot && settings.teams.length < TEAMS.length;

  const draftPlayer = useCallback(
    (prospectId: string) => {
      setDetails(null);
      setSearch('');
      setWanted(undefined);
      dispatch({ type: 'draft', prospectId });
    },
    [dispatch],
  );
  const openTrade = useCallback(() => {
    if (!slot || !canTrade) return;
    const others = draft.slots.slice(draft.picks.length).filter((s) => {
      return !settings.teams.includes(s.team);
    });
    // On your pick, start with the next team in line. Otherwise, the team on the clock.
    const partner = others[0]?.team ?? TEAMS.find((t) => !settings.teams.includes(t.code))!.code;
    setTrading({
      userTeam: team,
      cpuTeam: partner,
      userSends: nextUserPick ? [{ kind: 'current', overall: nextUserPick.overall }] : [],
      cpuSends:
        usersTurn || others[0]?.overall !== slot.overall
          ? []
          : [{ kind: 'current', overall: slot.overall }],
    });
  }, [slot, canTrade, draft, settings.teams, team, nextUserPick, usersTurn]);
  const makeTrade = (proposal: TradeProposal) => {
    dispatch({ type: 'trade', proposal });
    track('trade_completed', { source: proposal === offer ? 'offer' : 'proposal' });
    setTrading(null);
    const got = proposal.cpuSends.map((asset) => assetLabel(asset, proposal.cpuTeam)).join(', ');
    setTradeNews(`Trade done with ${proposal.cpuTeam}. You get ${got}.`);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }
      const from = event.target as HTMLElement;
      const searching = from === searchRef.current;
      if (!searching && from.closest('input, select, textarea')) return;
      const move = (by: number) => {
        event.preventDefault();
        const index = matches.findIndex((p) => p.id === target?.id) + by;
        setWanted(matches[Math.max(0, Math.min(matches.length - 1, index))]?.id);
      };
      if (event.key === 'ArrowDown' || (event.key === 'j' && !searching)) move(1);
      else if (event.key === 'ArrowUp' || (event.key === 'k' && !searching)) move(-1);
      else if (event.key === 'Escape' && searching) {
        setSearch('');
        searchRef.current?.blur();
      } else if (event.key === 'Enter') {
        // Enter on a focused control presses that control.
        if (from.closest('button, a, summary') || !usersTurn || !target || event.repeat) return;
        event.preventDefault();
        draftPlayer(target.id);
      } else if (searching) return;
      else if (event.key === '/') {
        event.preventDefault();
        setView('Prospects');
        // The panel may have been hidden, so wait until it can take focus.
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        openTrade();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [matches, target, usersTurn, draftPlayer, openTrade]);

  const finished = useMemo(() => {
    if (slot) return null;
    return {
      report: buildReport(config, draft, settings.rounds),
      input: {
        settings,
        slots: config.slots.map(({ round, team }) => ({ round, team })),
        picks: draft.picks.map((pick) => pick.prospectId),
        trades: draft.trades.map((trade) => ({
          ...trade,
          userSends: [...trade.userSends],
          cpuSends: [...trade.cpuSends],
        })),
      },
    };
  }, [slot, config, draft, settings]);

  if (!slot) {
    return (
      <Suspense>
        <FinishScreen {...finished!} />
      </Suspense>
    );
  }

  const last = draft.picks.at(-1);
  const lastPlayer = last && byId.get(last.prospectId);
  const pickNews =
    last && lastPlayer
      ? `${room.lastStep > 1 ? `${room.lastStep} picks made. ` : ''}Pick ${last.overall}: ${last.team} take ${lastPlayer.name}, ${lastPlayer.position}.`
      : '';
  const away = nextUserPick ? nextUserPick.overall - slot.overall : 0;
  const status = usersTurn
    ? 'Your pick'
    : offer
      ? 'Waiting for your answer'
      : paused
        ? 'Paused'
        : 'Picking';

  const clockBar = (
    <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:gap-8">
      <div className="flex min-w-0 items-center gap-4 @4xl:flex-1 @4xl:gap-10">
        <div className="flex shrink-0 items-center gap-3">
          <span className="min-w-12 font-display text-5xl leading-none font-bold @4xl:text-7xl">
            {slot.overall}
          </span>
          <div>
            <span className="text-primary">
              <TeamBadge code={slot.team} />
            </span>
            <p
              className={`mt-1 text-label font-semibold ${usersTurn ? '' : offer ? 'text-amber' : 'text-secondary'}`}
            >
              {status}
            </p>
          </div>
        </div>
        <div className="min-w-0 flex-1 text-right text-label @4xl:text-left">
          {usersTurn && target ? (
            <>
              <p className="truncate font-display text-2xl leading-tight font-bold @4xl:text-4xl">
                {target.name}
              </p>
              <p className="truncate">
                {target.position}, {target.school}, ranked {target.rank}
              </p>
            </>
          ) : nextUserPick ? (
            <>
              <p className="font-display text-2xl leading-tight font-semibold">
                You pick at {nextUserPick.overall}
              </p>
              <p className="text-secondary">
                {away} {away === 1 ? 'pick' : 'picks'} away
              </p>
            </>
          ) : (
            <p className="text-secondary">You have no picks left</p>
          )}
        </div>
      </div>
      <div className="flex gap-2">
        {usersTurn ? (
          <Button
            variant="onAccent"
            className="min-w-0 flex-1 @4xl:min-w-48"
            disabled={!target}
            onClick={() => target && draftPlayer(target.id)}
          >
            <span className="truncate">Draft {target ? target.name : 'a player'}</span>
          </Button>
        ) : (
          <>
            <Button onClick={() => dispatch({ type: 'togglePause' })}>
              {paused ? 'Resume' : 'Pause'}
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                if (offer) dispatch({ type: 'declineOffer' });
                dispatch({ type: 'simToNext' });
              }}
            >
              {nextUserPick ? `Sim to pick ${nextUserPick.overall}` : 'Sim to the end'}
            </Button>
          </>
        )}
        {canTrade && (
          <Button variant="trade" onClick={openTrade}>
            Trade
          </Button>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {pickNews}
        {usersTurn ? ` You are on the clock at pick ${slot.overall}.` : ''}
        {offer ? ` The ${getTeam(offer.cpuTeam).name} offer you a trade.` : ''}
      </p>
      <p aria-live="polite" className="sr-only">
        {tradeNews}
      </p>
    </div>
  );

  const mySlots = draft.slots.filter((s) => settings.teams.includes(s.team));
  const playerAt = (s: Slot) => {
    const made = draft.picks[s.overall - 1];
    return made && byId.get(made.prospectId);
  };

  return (
    <>
      <DraftBoardShell
        view={view}
        onViewChange={setView}
        selfScrolling={['Prospects']}
        clockBar={clockBar}
        clockTone={usersTurn ? 'emerald' : undefined}
        overlay={
          offer &&
          !trading && (
            <OfferCard
              offer={offer}
              onAccept={() => makeTrade(offer)}
              onDecline={() => dispatch({ type: 'declineOffer' })}
              onChange={() => setTrading(offer)}
            />
          )
        }
        panels={{
          Board: (
            <FollowClock overall={slot.overall}>
              {draft.slots.map((s) => (
                <li
                  key={s.overall}
                  className="[contain-intrinsic-size:auto_5rem] [content-visibility:auto]"
                >
                  <BoardRow
                    slot={s}
                    player={playerAt(s)}
                    onTheClock={s.overall === slot.overall}
                    mine={settings.teams.includes(s.team)}
                  />
                </li>
              ))}
            </FollowClock>
          ),
          Prospects: (
            <ProspectPanel
              prospects={matches}
              atPick={nextUserPick?.overall}
              targetId={target?.id}
              topNeeds={topNeeds}
              search={search}
              position={position}
              searchRef={searchRef}
              onSearch={setSearch}
              onPosition={setPosition}
              onTarget={setWanted}
              onDetails={setDetails}
            />
          ),
          'My Picks': (
            <div className="grid gap-6">
              {mySlots.length > 0 ? (
                <ol className="grid gap-2">
                  {mySlots.map((s) => (
                    <li key={s.overall}>
                      <BoardRow
                        slot={s}
                        player={playerAt(s)}
                        onTheClock={s.overall === slot.overall}
                      />
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-label text-secondary">
                  You have no picks in these rounds. Trade for one, or sim to the end.
                </p>
              )}
              <section>
                <h3 className="text-label font-semibold">{getTeam(team).name} needs</h3>
                <ul className="mt-2 grid gap-1.5">
                  {needs.map(({ position: spot, level }) => (
                    <li key={spot} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3">
                      <PositionPill position={spot} />
                      <span aria-hidden="true" className="h-1.5 bg-elevated">
                        <span
                          className={`block h-full ${level >= 4 ? 'bg-primary' : 'bg-border-strong'}`}
                          style={{ width: `${level * 20}%` }}
                        />
                      </span>
                      <span
                        className={`w-14 text-right text-label ${level >= 4 ? 'font-semibold' : 'text-secondary'}`}
                      >
                        {level === 0 ? 'Filled' : NEED_LABELS[level - 1]}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <p className="flex justify-between text-label">
                <span className="font-semibold">Cap space</span>
                <span className="font-mono text-data text-secondary tabular-nums">
                  {cap === null ? 'Not set' : `${cap < 0 ? '\u2212' : ''}$${Math.abs(cap)}M`}
                </span>
              </p>
            </div>
          ),
          Trades: (
            <div className="grid gap-4">
              {canTrade ? (
                <Button variant="trade" onClick={openTrade}>
                  Propose a trade
                </Button>
              ) : (
                <p className="text-label text-secondary">
                  You run all 32 teams, so there is nobody to trade with.
                </p>
              )}
              {draft.trades.length === 0 ? (
                canTrade && (
                  <p className="text-label text-secondary">
                    No trades yet. Teams will call you when they want your pick.
                  </p>
                )
              ) : (
                <ul className="border-t border-border">
                  {draft.trades.map((trade, index) => (
                    <li key={index} className="border-b border-border py-3 text-label">
                      <p className="font-semibold">
                        {trade.userTeam} with {trade.cpuTeam}
                      </p>
                      <p className="text-secondary">
                        Sent {trade.userSends.map((a) => assetLabel(a, trade.userTeam)).join(', ')}{' '}
                        ({sideValue(trade.userSends)})
                      </p>
                      <p className="text-secondary">
                        Got {trade.cpuSends.map((a) => assetLabel(a, trade.cpuTeam)).join(', ')} (
                        {sideValue(trade.cpuSends)})
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        }}
      />
      <Suspense>
        {details && (
          <ProspectDialog
            prospect={details}
            onClose={() => setDetails(null)}
            onDraft={usersTurn ? () => draftPlayer(details.id) : undefined}
          />
        )}
        {trading && (
          <TradeDialog
            config={config}
            state={draft}
            initial={trading}
            onClose={() => setTrading(null)}
            onTrade={makeTrade}
          />
        )}
      </Suspense>
    </>
  );
}
