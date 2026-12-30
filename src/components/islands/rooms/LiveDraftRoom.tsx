import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ClockTimer } from '@/components/ui/ClockTimer';
import { DraftBoardShell, type DraftView } from '@/components/ui/DraftBoardShell';
import { TeamBadge } from '@/components/ui/TeamBadge';
import { track } from '@/lib/analytics';
import type { Position } from '@/lib/draft/display';
import { getTeam, TEAMS, type TeamCode } from '@/lib/draft/teams';
import {
  availableProspects,
  currentSlot,
  draftedPositions,
  nextUserSlot,
  type Slot,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { CPU_CLOCK_SEC, undoTarget } from '@/lib/engine/roomDraft';
import { roomConfig, roomDraft, teamOwners } from '@/lib/rooms/draft';
import type { RoomBoard, RoomSnapshot, RoomTrade } from '@/lib/rooms/types';
import { assetLabel } from '@/lib/simulator/report';
import type { SimProspect } from '@/lib/simulator/types';
import { BoardList, MyPicks } from '../room/BoardList';
import { liveNeeds } from '../room/format';
import { OfferCard } from '../room/OfferCard';
import { ProspectPanel } from '../room/ProspectPanel';
import { TeamNeedsList } from '../room/TeamNeedsList';
import { TradeLog } from '../room/TradeLog';
import { useProspectPicker } from '../room/useProspectPicker';
import { post } from './api';
import { RoomFeed } from './RoomFeed';
import { RoomPeople } from './RoomPeople';
import { useRoom } from './useRoom';
import { useAutoAdvance, useClockTone, useSecondsLeft } from './useRoomClock';

const TradeDialog = lazy(() => import('../room/TradeDialog'));
const ProspectDialog = lazy(() => import('../room/ProspectDialog'));

/** The only part that renders as time passes. */
function RoomClock(props: {
  room: RoomSnapshot;
  offset: number | null;
  total: number;
  onAccent: boolean;
}) {
  const seconds = useSecondsLeft(props.room, props.offset);
  return (
    <ClockTimer
      seconds={seconds}
      total={props.total}
      paused={props.room.status === 'paused'}
      onAccent={props.onAccent}
    />
  );
}

export interface LiveDraftRoomProps {
  initial: RoomSnapshot;
  board: RoomBoard;
  userId: string;
}

export function LiveDraftRoom({ initial, board, userId }: LiveDraftRoomProps) {
  const { room, online, connected, clockOffset, refresh } = useRoom(initial, userId);
  const [view, setView] = useState<DraftView>('Prospects');
  const [details, setDetails] = useState<SimProspect | null>(null);
  const [trading, setTrading] = useState<TradeProposal | null>(null);
  /** The offer being changed. It is declined when the new one goes out. */
  const [countering, setCountering] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [news, setNews] = useState('');
  const [busy, setBusy] = useState(false);

  const owners = useMemo(() => teamOwners(room.members), [room.members]);
  const myTeams = useMemo(
    () => room.members.find((member) => member.userId === userId)?.teams ?? [],
    [room.members, userId],
  );
  /** From this person's side: only their own teams count as user teams. */
  const config = useMemo(() => roomConfig(board, room, myTeams), [board, room, myTeams]);
  const draft = useMemo(() => roomDraft(config, room), [config, room]);
  const people = useMemo(
    () =>
      new Map(
        [...owners].filter(([, o]) => o.userId !== userId).map(([team, o]) => [team, o.name]),
      ),
    [owners, userId],
  );

  const slot = currentSlot(draft);
  const owner = slot && owners.get(slot.team);
  const usersTurn = owner?.userId === userId;
  const paused = room.status === 'paused';
  const nextPick = nextUserSlot(config, draft);
  const isHost = room.hostId === userId;
  const host = room.members.find((member) => member.userId === room.hostId);

  const turn = [...online].sort().indexOf(userId);
  useAutoAdvance(room, clockOffset, turn, refresh);
  const tone = useClockTone(room, clockOffset);

  // The draft is over, so go to the results.
  useEffect(() => {
    if (room.status === 'completed') location.replace(`/room/${room.code}/leaderboard`);
  }, [room.status, room.code]);

  // Slow drafts sit in a background tab, so the tab says whose turn it is.
  useEffect(() => {
    document.title = `${usersTurn ? 'Your pick' : `Pick ${room.currentPick}`} | ${room.name}`;
  }, [usersTurn, room.currentPick, room.name]);

  const byId = useMemo(() => new Map(board.prospects.map((p) => [p.id, p])), [board]);
  const available = useMemo(() => availableProspects(config, draft), [config, draft]);

  /** Runs one request, shows what went wrong, and always ends on the room's real state. */
  const act = useCallback(
    async (path: string, body: object = {}) => {
      setProblem(null);
      setBusy(true);
      try {
        await post(`/${room.code}/${path}`, body);
        return true;
      } catch (error) {
        setProblem((error as Error).message);
        return false;
      } finally {
        await refresh();
        setBusy(false);
      }
    },
    [room.code, refresh],
  );

  const canPick = usersTurn && !paused && !busy;
  const draftPlayer = (prospectId: string) => {
    if (!slot || !canPick) return;
    setDetails(null);
    picker.clear();
    void act('pick', { overall: slot.overall, prospectId });
  };
  const canTrade = !!slot && myTeams.length > 0 && myTeams.length < TEAMS.length;
  const openTrade = () => {
    if (!slot || !canTrade) return;
    const other = draft.slots.slice(draft.picks.length).find((s) => !myTeams.includes(s.team));
    setCountering(null);
    setTrading({
      userTeam: nextPick?.team ?? myTeams[0]!,
      cpuTeam: other?.team ?? TEAMS.find((t) => !myTeams.includes(t.code))!.code,
      userSends: nextPick ? [{ kind: 'current', overall: nextPick.overall }] : [],
      cpuSends:
        usersTurn || other?.overall !== slot.overall
          ? []
          : [{ kind: 'current', overall: slot.overall }],
    });
  };
  const picker = useProspectPicker(available, {
    canDraft: canPick,
    onDraft: draftPlayer,
    onTrade: openTrade,
    onSearchKey: () => setView('Prospects'),
  });
  const { target } = picker;

  const sendTrade = async (proposal: TradeProposal) => {
    const { done } = await post<{ done: boolean }>(`/${room.code}/trades`, {
      fromTeam: proposal.userTeam,
      toTeam: proposal.cpuTeam,
      offered: proposal.userSends,
      requested: proposal.cpuSends,
    });
    if (countering !== null) {
      // Already closed if the new offer settled the same picks.
      await post(`/${room.code}/trades/${countering}`, { answer: 'reject' }).catch(() => {});
    }
    if (done) track('trade_completed', { source: 'proposal' });
    setTrading(null);
    setProblem(null);
    setNews(
      done
        ? `Trade done with ${proposal.cpuTeam}.`
        : `Offer sent to ${people.get(proposal.cpuTeam)}.`,
    );
    await refresh();
  };

  const pending = room.trades.filter((trade) => trade.status === 'pending');
  const incoming = pending.filter((trade) => myTeams.includes(trade.toTeam));
  const sent = pending.filter((trade) => myTeams.includes(trade.fromTeam));
  /** Seen from the side that has to answer. */
  const flip = (trade: RoomTrade): TradeProposal => ({
    userTeam: trade.toTeam,
    cpuTeam: trade.fromTeam,
    userSends: trade.requested,
    cpuSends: trade.offered,
  });
  const offer = incoming[0];

  const team: TeamCode | undefined = (usersTurn ? slot?.team : nextPick?.team) ?? myTeams[0];
  const needs = team ? liveNeeds(config.needs[team], draftedPositions(config, draft, team)) : [];
  const urgent = needs
    .filter((need) => need.level >= 4)
    .map((need) => need.position)
    .join();
  const topNeeds = useMemo(() => new Set(urgent.split(',') as Position[]), [urgent]);

  // What screen readers hear about picks, including a run of several at once.
  const seen = useRef(draft.picks.length);
  const [pickNews, setPickNews] = useState('');
  useEffect(() => {
    const made = draft.picks.length - seen.current;
    seen.current = draft.picks.length;
    const last = draft.picks.at(-1);
    if (made <= 0 || !last) return;
    const player = byId.get(last.prospectId)!;
    setPickNews(
      `${made > 1 ? `${made} picks made. ` : ''}Pick ${last.overall}: ${last.team} take ${player.name}, ${player.position}.`,
    );
  }, [draft, byId]);

  if (!slot) {
    return (
      <div className="grid h-full place-items-center">
        <p role="status" className="font-display text-heading font-semibold">
          Grading the draft
        </p>
      </div>
    );
  }

  const away = nextPick ? nextPick.overall - slot.overall : 0;
  const who = usersTurn ? 'Your pick' : (owner?.name ?? 'CPU');
  const solid = usersTurn && !paused;
  const playerAt = (s: Slot) => {
    const made = draft.picks[s.overall - 1];
    return made && byId.get(made.prospectId);
  };

  const clockBar = (
    <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:gap-8">
      <div className="flex min-w-0 items-center gap-4 @4xl:flex-1 @4xl:gap-8">
        <div className="flex min-w-0 shrink-0 items-center gap-3">
          <span className="min-w-12 font-display text-5xl leading-none font-bold @4xl:text-7xl">
            {slot.overall}
          </span>
          <div className="min-w-0">
            <span className="text-primary">
              <TeamBadge code={slot.team} />
            </span>
            <p
              className={`mt-1 max-w-24 truncate text-label font-semibold @4xl:max-w-40 ${solid ? '' : 'text-secondary'}`}
            >
              {who}
            </p>
          </div>
        </div>
        <div className="min-w-0 flex-1 @4xl:max-w-xl">
          <RoomClock
            room={room}
            offset={clockOffset}
            total={owner ? room.timerSec : CPU_CLOCK_SEC}
            onAccent={solid}
          />
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {usersTurn ? (
          <Button
            variant={solid ? 'onAccent' : 'secondary'}
            className="min-w-0 flex-1 @4xl:min-w-56"
            disabled={!target || !canPick}
            onClick={() => target && draftPlayer(target.id)}
          >
            <span className="truncate">
              {paused ? 'Clock is paused' : `Draft ${target ? target.name : 'a player'}`}
            </span>
          </Button>
        ) : (
          <p className="min-w-0 flex-1 truncate text-label @4xl:text-right">
            {nextPick ? (
              <>
                <span className="font-semibold">You pick at {nextPick.overall}</span>
                <span className="text-secondary">
                  , {away} {away === 1 ? 'pick' : 'picks'} away
                </span>
              </>
            ) : (
              <span className="text-secondary">
                {myTeams.length > 0 ? 'You have no picks left' : 'You are watching this one'}
              </span>
            )}
          </p>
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
      </p>
      <p aria-live="polite" className="sr-only">
        {offer ? `The ${getTeam(offer.fromTeam).name} offer you a trade.` : news}
      </p>
    </div>
  );

  const alert =
    problem ??
    (connected ? null : 'Reconnecting. Picks still count, but this screen may be behind.');

  return (
    <>
      <DraftBoardShell
        view={view}
        onViewChange={setView}
        selfScrolling={['Prospects', 'Room']}
        clockBar={clockBar}
        clockTone={solid ? tone : undefined}
        notice={
          alert && (
            <div
              role="alert"
              className="flex items-center justify-between gap-4 border-b border-amber bg-surface px-4 text-label"
            >
              <p className="py-2.5">{alert}</p>
              {problem && (
                <Button variant="quiet" onClick={() => setProblem(null)}>
                  Dismiss
                </Button>
              )}
            </div>
          )
        }
        overlay={
          offer &&
          !trading && (
            <OfferCard
              key={offer.id}
              offer={flip(offer)}
              from={people.get(offer.fromTeam)}
              busy={busy}
              onAccept={async () => {
                if (await act(`trades/${offer.id}`, { answer: 'accept' })) {
                  track('trade_completed', { source: 'offer' });
                }
              }}
              onDecline={() => void act(`trades/${offer.id}`, { answer: 'reject' })}
              onChange={() => {
                setCountering(offer.id);
                setTrading(flip(offer));
              }}
            />
          )
        }
        panels={{
          Board: (
            <BoardList
              slots={draft.slots}
              current={slot.overall}
              playerAt={playerAt}
              isMine={(s) => myTeams.includes(s.team)}
            />
          ),
          Prospects: (
            <ProspectPanel
              {...picker.panelProps}
              atPick={nextPick?.overall}
              topNeeds={topNeeds}
              onDetails={setDetails}
            />
          ),
          'My Picks': team ? (
            <div className="grid gap-6">
              <MyPicks
                slots={draft.slots.filter((s) => myTeams.includes(s.team))}
                current={slot.overall}
                playerAt={playerAt}
              />
              <TeamNeedsList
                team={team}
                needs={needs}
                cap={board.teams.find((t) => t.code === team)?.capSpaceM ?? null}
              />
            </div>
          ) : (
            <p className="text-label text-secondary">
              You did not claim a team, so you are here to watch and talk.
            </p>
          ),
          Trades: (
            <div className="grid gap-4">
              {canTrade && (
                <Button variant="trade" onClick={openTrade}>
                  Propose a trade
                </Button>
              )}
              {sent.map((trade) => (
                <div key={trade.id} className="border border-amber p-3 text-label">
                  <p className="font-semibold">Waiting for {people.get(trade.toTeam)}</p>
                  <p className="text-secondary">
                    You send{' '}
                    {trade.offered.map((asset) => assetLabel(asset, trade.fromTeam)).join(', ')}
                  </p>
                  <p className="text-secondary">
                    You get{' '}
                    {trade.requested.map((asset) => assetLabel(asset, trade.toTeam)).join(', ')}
                  </p>
                  <Button
                    className="mt-3 w-full"
                    disabled={busy}
                    onClick={() => void act(`trades/${trade.id}`, { answer: 'withdraw' })}
                  >
                    Take it back
                  </Button>
                </div>
              ))}
              {draft.trades.length > 0 ? (
                <TradeLog trades={draft.trades} />
              ) : (
                <p className="text-label text-secondary">No trades in this draft yet.</p>
              )}
            </div>
          ),
          Room: (
            <div className="flex min-h-0 flex-1 flex-col">
              {isHost && (
                <div
                  role="group"
                  aria-label="Host controls"
                  className="mb-1 grid grid-cols-3 gap-2"
                >
                  <Button
                    className="px-1"
                    disabled={busy}
                    onClick={() => void act('host', { action: paused ? 'resume' : 'pause' })}
                  >
                    {paused ? 'Resume' : 'Pause'}
                  </Button>
                  <Button
                    className="px-1"
                    disabled={busy || paused || !owner}
                    onClick={() =>
                      void act('host', { action: 'autopick', currentPick: slot.overall })
                    }
                  >
                    Auto-pick
                  </Button>
                  <Button
                    className="px-1"
                    disabled={
                      busy ||
                      undoTarget({ ...config, userTeams: [...owners.keys()] }, draft) === null
                    }
                    onClick={() => void act('host', { action: 'undo', currentPick: slot.overall })}
                  >
                    Undo pick
                  </Button>
                </div>
              )}
              {paused && !isHost && (
                <p className="mb-1 text-label text-amber">
                  {host?.name ?? 'The host'} paused the clock.
                </p>
              )}
              <details className="shrink-0 border-b border-border">
                <summary className="flex min-h-11 cursor-pointer items-center text-label font-medium">
                  {online.size} of {room.members.length} here now
                </summary>
                <div className="max-h-40 overflow-y-auto border-t border-border">
                  <RoomPeople room={room} userId={userId} online={online} refresh={refresh} />
                </div>
              </details>
              <RoomFeed code={room.code} messages={room.messages} refresh={refresh} />
            </div>
          ),
        }}
      />
      <Suspense>
        {details && (
          <ProspectDialog
            prospect={details}
            onClose={() => setDetails(null)}
            onDraft={canPick ? () => draftPlayer(details.id) : undefined}
          />
        )}
        {trading && (
          <TradeDialog
            config={config}
            state={draft}
            initial={trading}
            people={people}
            onClose={() => setTrading(null)}
            onTrade={sendTrade}
          />
        )}
      </Suspense>
    </>
  );
}
