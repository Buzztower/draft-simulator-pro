import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { DraftBoardShell, type DraftView } from '@/components/ui/DraftBoardShell';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { track } from '@/lib/analytics';
import type { Position } from '@/lib/draft/display';
import { getTeam, TEAMS } from '@/lib/draft/teams';
import {
  availableProspects,
  draftedPositions,
  type Slot,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { buildConfig } from '@/lib/simulator/replay';
import { assetLabel, buildReport } from '@/lib/simulator/report';
import { settingsQuery } from '@/lib/simulator/settings';
import type { MockSettings, SimProspect, SimTeam } from '@/lib/simulator/types';
import { BoardList, MyPicks } from './room/BoardList';
import { liveNeeds } from './room/format';
import { OfferCard } from './room/OfferCard';
import { ProspectPanel } from './room/ProspectPanel';
import { TeamNeedsList } from './room/TeamNeedsList';
import { TradeLog } from './room/TradeLog';
import { useMockDraft } from './room/useMockDraft';
import { useProspectPicker } from './room/useProspectPicker';

const TradeDialog = lazy(() => import('./room/TradeDialog'));
const ProspectDialog = lazy(() => import('./room/ProspectDialog'));
const FinishScreen = lazy(() => import('./room/FinishScreen'));

export interface DraftRoomProps {
  settings: MockSettings;
  teams: SimTeam[];
  slots: Slot[];
  prospects: SimProspect[];
}

export function DraftRoom({ settings, teams, slots, prospects }: DraftRoomProps) {
  const config = useMemo(
    () => buildConfig(settings, { teams, slots, prospects }),
    [settings, teams, slots, prospects],
  );
  const [view, setView] = useState<DraftView>('Prospects');
  const [details, setDetails] = useState<SimProspect | null>(null);
  const [trading, setTrading] = useState<TradeProposal | null>(null);
  const [tradeNews, setTradeNews] = useState('');

  const room = useMockDraft(
    config,
    settings.speed,
    settingsQuery(settings),
    !!details || !!trading,
  );
  const { draft, slot, usersTurn, offer, nextUserPick, paused, dispatch } = room;

  const byId = useMemo(() => new Map(prospects.map((p) => [p.id, p])), [prospects]);
  const available = useMemo(() => availableProspects(config, draft), [config, draft]);
  const picker = useProspectPicker(available, {
    canDraft: usersTurn,
    onDraft: (id) => draftPlayer(id),
    onTrade: () => openTrade(),
    onSearchKey: () => setView('Prospects'),
  });
  const { target, clear: clearPicker } = picker;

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
      clearPicker();
      dispatch({ type: 'draft', prospectId });
    },
    [dispatch, clearPicker],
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
            <BoardList
              slots={draft.slots}
              current={slot.overall}
              playerAt={playerAt}
              isMine={(s) => settings.teams.includes(s.team)}
            />
          ),
          Prospects: (
            <ProspectPanel
              {...picker.panelProps}
              atPick={nextUserPick?.overall}
              topNeeds={topNeeds}
              onDetails={setDetails}
            />
          ),
          'My Picks': (
            <div className="grid gap-6">
              {mySlots.length > 0 ? (
                <MyPicks slots={mySlots} current={slot.overall} playerAt={playerAt} />
              ) : (
                <p className="text-label text-secondary">
                  You have no picks in these rounds. Trade for one, or sim to the end.
                </p>
              )}
              <TeamNeedsList team={team} needs={needs} cap={cap} />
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
                <TradeLog trades={draft.trades} />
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
