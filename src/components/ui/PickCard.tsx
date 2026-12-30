import { formatSlot, valueDelta, type Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';
import { PositionPill } from './PositionPill';
import { TeamBadge } from './TeamBadge';
import { toneText } from './tones';

export interface PickedPlayer {
  name: string;
  position: Position;
  school: string;
  boardRank: number;
}

export interface PickCardProps {
  overall: number;
  round: number;
  pickInRound: number;
  team: TeamCode;
  /** Omit while the pick has not been made. */
  player?: PickedPlayer;
  onTheClock?: boolean;
  /** Marks the user's own picks in a list of everyone's. */
  mine?: boolean;
  /** Turns the player name into a link that covers the whole card. */
  href?: string;
  preview?: 'hover' | 'focus';
}

export function PickCard(props: PickCardProps) {
  const {
    overall,
    round,
    pickInRound,
    team,
    player,
    onTheClock = false,
    href,
    preview,
    mine,
  } = props;
  const delta = player && valueDelta(overall, player.boardRank);
  return (
    <article
      data-preview={preview}
      aria-label={`Pick ${overall}${mine ? ', yours' : ''}`}
      className={`relative grid min-h-18 grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 border px-3 py-2.5 transition-colors ${
        onTheClock ? 'border-emerald bg-surface' : 'border-border bg-surface'
      } ${player || onTheClock ? '' : 'border-dashed'} ${mine ? 'border-l-3 border-l-primary' : ''} ${href ? 'hover:border-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-cyan' : ''}`}
    >
      <div className="text-center">
        <p
          className={`font-display text-3xl leading-none font-bold ${player || onTheClock ? '' : 'text-secondary'}`}
        >
          {overall}
        </p>
        <p className="mt-1 font-mono text-xs text-secondary tabular-nums">
          {formatSlot(round, pickInRound)}
        </p>
      </div>
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          {player ? (
            <p className="truncate font-semibold">
              {href ? (
                <a href={href} className="outline-none after:absolute after:inset-0">
                  {player.name}
                </a>
              ) : (
                player.name
              )}
            </p>
          ) : (
            <p className={onTheClock ? 'font-semibold text-emerald' : 'text-secondary'}>
              {onTheClock ? 'On the clock' : 'Upcoming'}
            </p>
          )}
          <TeamBadge code={team} />
        </div>
        {player && delta && (
          <div className="mt-1.5 flex items-center gap-2">
            <PositionPill position={player.position} />
            <p className="min-w-0 flex-1 truncate text-label text-secondary">{player.school}</p>
            <p
              className={`font-mono text-data font-medium whitespace-nowrap tabular-nums ${toneText[delta.tone]}`}
            >
              {delta.label}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}
