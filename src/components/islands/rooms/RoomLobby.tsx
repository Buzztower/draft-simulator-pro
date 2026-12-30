import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { TeamTile, teamTileClass } from '@/components/ui/TeamTile';
import { getTeam, TEAMS, type TeamCode } from '@/lib/draft/teams';
import { teamOwners } from '@/lib/rooms/draft';
import { timerLabel, type RoomSnapshot } from '@/lib/rooms/types';
import { post } from './api';
import { RoomFeed } from './RoomFeed';
import { RoomPeople } from './RoomPeople';
import { useRoom } from './useRoom';

const DIVISIONS = [...new Set(TEAMS.map((team) => `${team.conference} ${team.division}`))];

function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-stretch border border-border-strong">
      <p className="flex min-w-0 flex-1 items-center bg-surface px-3 font-mono text-data">
        <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
      </p>
      <Button
        className="rounded-none border-y-0 border-r-0"
        onClick={() =>
          navigator.clipboard.writeText(url).then(
            () => setCopied(true),
            // Blocked by the browser. The link is on screen to copy by hand.
            () => setCopied(false),
          )
        }
      >
        <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
      </Button>
    </div>
  );
}

export interface RoomLobbyProps {
  initial: RoomSnapshot;
  userId: string;
  url: string;
  /** Each team's first pick in this draft. Teams that are missing have none. */
  firstPicks: Partial<Record<TeamCode, number>>;
}

export function RoomLobby({ initial, userId, url, firstPicks }: RoomLobbyProps) {
  const { room, online, connected, refresh } = useRoom(initial, userId);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const owners = teamOwners(room.members);
  const host = room.members.find((member) => member.userId === room.hostId);
  const isHost = room.hostId === userId;
  const canStart = [...owners.keys()].some((team) => firstPicks[team]);

  // The draft has started, so load the draft room.
  useEffect(() => {
    if (room.status !== 'lobby') location.reload();
  }, [room.status]);

  const act = async (path: string, body?: object) => {
    setProblem(null);
    try {
      await post(`/${room.code}/${path}`, body);
    } catch (error) {
      setProblem((error as Error).message);
      setStarting(false);
    }
    await refresh();
  };

  const mine = [...owners].filter(([, owner]) => owner.userId === userId).map(([team]) => team);

  return (
    <div>
      <header className="grid items-end gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          <h1 className="font-display text-5xl leading-[0.95] font-bold text-balance break-words sm:text-display">
            {room.name}
          </h1>
          <p className="mt-3 text-secondary">
            {room.rounds} {room.rounds === 1 ? 'round' : 'rounds'}, {room.mode} draft,{' '}
            {timerLabel(room.timerSec)} per pick
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-label font-medium text-secondary">Send this to your friends</p>
          <InviteLink url={url} />
        </div>
      </header>

      <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section aria-labelledby="claim-heading" className="min-w-0">
          <h2 id="claim-heading" className="font-display text-heading font-semibold">
            Claim your teams
          </h2>
          <p className="mt-1 text-label text-secondary">
            Take one or more. The CPU runs whatever is left.
          </p>
          <div className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {DIVISIONS.map((division) => (
              <div key={division} role="group" aria-label={division}>
                <h3 className="mb-2 text-label font-medium text-secondary">{division}</h3>
                <ul className="grid grid-cols-4 gap-1.5">
                  {TEAMS.filter((t) => `${t.conference} ${t.division}` === division).map((team) => {
                    const owner = owners.get(team.code);
                    const isMine = owner?.userId === userId;
                    const first = firstPicks[team.code];
                    const tile = (
                      <TeamTile
                        code={team.code}
                        note={
                          isMine ? 'Yours' : (owner?.name ?? (first ? `Pick ${first}` : 'No picks'))
                        }
                        compact
                      />
                    );
                    return (
                      <li key={team.code} className="flex min-w-0">
                        {owner && !isMine ? (
                          <div
                            className="flex w-full min-w-0 flex-col justify-center border border-l-3 border-dashed border-border-strong px-2.5 py-2 text-secondary"
                            style={{ borderLeftColor: team.accent }}
                          >
                            {tile}
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-pressed={isMine}
                            onClick={() => void act('claim', { team: team.code, claimed: !isMine })}
                            className={teamTileClass}
                            style={{ borderLeftColor: team.accent }}
                          >
                            {tile}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <div className="grid content-start gap-8">
          <section aria-labelledby="people-heading">
            <h2 id="people-heading" className="mb-2 font-display text-heading font-semibold">
              In the room
            </h2>
            <RoomPeople room={room} userId={userId} online={online} refresh={refresh} />
          </section>
          <section aria-labelledby="chat-heading" className="flex h-80 flex-col">
            <h2 id="chat-heading" className="font-display text-heading font-semibold">
              Chat
            </h2>
            <RoomFeed code={room.code} messages={room.messages} refresh={refresh} />
          </section>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-5 mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border-strong bg-canvas px-5 py-3 sm:-mx-8 sm:px-8">
        <p className="min-w-0 flex-1 truncate font-display text-2xl font-semibold">
          {mine.length === 0
            ? 'No team yet'
            : mine.length > 3
              ? `${mine.length} teams`
              : mine.map((code) => getTeam(code).name).join(', ')}
        </p>
        {isHost ? (
          <Button
            variant="primary"
            className="min-h-12 sm:w-72"
            disabled={!canStart || starting}
            onClick={() => {
              setStarting(true);
              void act('start');
            }}
          >
            {starting ? 'Starting' : canStart ? 'Start the draft' : 'Claim a team to start'}
          </Button>
        ) : (
          <p className="text-label text-secondary">
            {host ? `${host.name} starts the draft` : 'Waiting for the host'}
          </p>
        )}
        {(problem || !connected) && (
          <p role="alert" className={`w-full text-label ${problem ? 'text-red' : 'text-amber'}`}>
            {problem ?? 'Reconnecting to the room.'}
          </p>
        )}
      </div>
    </div>
  );
}
