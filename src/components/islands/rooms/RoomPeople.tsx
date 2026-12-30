import type { RoomSnapshot } from '@/lib/rooms/types';
import { useState } from 'react';
import { post } from './api';

/** Who is in the room, what they run and whether they are here now. */
export function RoomPeople({
  room,
  userId,
  online,
  refresh,
}: {
  room: RoomSnapshot;
  userId: string;
  online: ReadonlySet<string>;
  refresh: () => Promise<void>;
}) {
  /** Removing someone takes two clicks, because it gives their teams away. */
  const [asking, setAsking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async (target: string) => {
    if (asking !== target) return setAsking(target);
    setAsking(null);
    try {
      await post(`/${room.code}/remove`, { userId: target });
      await refresh();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <>
      <ul className="text-label">
        {room.members.map((member) => {
          const here = online.has(member.userId);
          const leaving = member.userId === userId;
          const removable = member.userId !== room.hostId && (leaving || room.hostId === userId);
          return (
            <li
              key={member.userId}
              className="flex min-h-11 items-center gap-2.5 border-b border-border last:border-b-0"
            >
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 ${here ? 'bg-emerald' : 'border border-secondary'}`}
              />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold">{member.name}</span>
                {leaving && ' (you)'}
                {member.userId === room.hostId && <span className="text-secondary"> host</span>}
                <span className="sr-only">{here ? ', online' : ', away'}</span>
              </span>
              <span className="shrink-0 font-mono text-data text-secondary">
                {member.teams.length > 4
                  ? `${member.teams.length} teams`
                  : member.teams.join(' ') ||
                    (room.status === 'lobby' ? 'No team yet' : 'Watching')}
              </span>
              {removable && (
                <button
                  type="button"
                  onClick={() => void remove(member.userId)}
                  onBlur={() => setAsking(null)}
                  aria-label={
                    leaving
                      ? asking === member.userId
                        ? 'Really leave the room'
                        : 'Leave the room'
                      : `${asking === member.userId ? 'Really remove' : 'Remove'} ${member.name}`
                  }
                  className={`min-h-11 shrink-0 px-2 font-medium transition-colors hover:text-primary ${asking === member.userId ? 'text-red' : 'text-secondary'}`}
                >
                  {asking === member.userId ? 'Sure?' : leaving ? 'Leave' : 'Remove'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {problem && (
        <p role="alert" className="text-label text-red">
          {problem}
        </p>
      )}
    </>
  );
}
