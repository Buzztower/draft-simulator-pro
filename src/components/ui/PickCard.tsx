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
  /** In a list of everyone's picks: true marks the user's own, false another team's. */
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
  // Solid green means the user is up. Another team on the clock only gets the outline.
  const solid = onTheClock && mine !== false;
  const delta = player && valueDelta(overall, player.boardRank);
  return (
    <article
      data-preview={preview}
      aria-label={`Pick ${overall}${mine ? ', yours' : ''}`}
      className={`relative grid min-h-18 grid-cols-[3.5rem_minmax(0,1fr)] border transition-[border-color] ${
        onTheClock
          ? `border-emerald ${solid ? 'bg-emerald text-canvas' : 'bg-surface text-emerald'}`
          : player
            ? 'border-border bg-surface'
            : mine
              ? 'border-border-strong'
              : 'border-dashed border-border'
      } ${href ? 'hover:border-secondary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-cyan' : ''}`}
    >
      <div
        className={`flex flex-col items-center justify-center ${
          onTheClock
            ? ''
            : mine
              ? 'bg-primary text-canvas'
              : player
                ? 'bg-elevated text-secondary'
                : 'text-secondary'
        }`}
      >
        <p
          className={`font-display text-4xl leading-none font-bold ${player && !mine ? 'text-primary' : ''}`}
        >
          {overall}
        </p>
        <p className="mt-0.5 font-mono text-xs tabular-nums">{formatSlot(round, pickInRound)}</p>
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-1.5 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          {player ? (
            <p className="truncate font-display text-2xl leading-none font-semibold">
              {href ? (
                <a href={href} className="outline-none after:absolute after:inset-0">
                  {player.name}
                </a>
              ) : (
                player.name
              )}
            </p>
          ) : (
            <p
              className={
                onTheClock
                  ? 'font-display text-2xl leading-none font-bold'
                  : 'text-label text-secondary'
              }
            >
              {onTheClock ? 'On the clock' : mine ? 'Your pick' : 'Upcoming'}
            </p>
          )}
          <span className="text-primary">
            <TeamBadge code={team} />
          </span>
        </div>
        {player && delta && (
          <div className="flex items-center gap-2">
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
