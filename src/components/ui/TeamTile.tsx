import { getTeam, type TeamCode } from '@/lib/draft/teams';

/**
 * Styles for the link or button around a TeamTile. Filled green when hovered or pressed.
 * Also set its left border color to the team's accent.
 */
export const teamTileClass =
  'group flex min-h-16 w-full flex-col justify-center border-l-3 bg-surface px-2.5 py-2 text-left transition-colors hover:bg-hover aria-pressed:bg-emerald aria-pressed:text-canvas xl:min-h-22 xl:px-3';

/** One plate of the team wall: the code, with the name on wide screens and an optional note. */
export function TeamTile({
  code,
  note,
  compact = false,
}: {
  code: TeamCode;
  note?: string;
  /** Keeps the phone layout at every width, for a narrower wall. */
  compact?: boolean;
}) {
  const { city, name } = getTeam(code);
  return (
    <>
      <span
        className={`font-display text-3xl leading-none font-bold ${compact ? '' : 'xl:text-5xl'}`}
      >
        {code}
      </span>
      <span className="mt-1 flex justify-between gap-0.5 text-xs text-secondary group-aria-pressed:text-canvas">
        <span className="sr-only">
          {city} {name}
        </span>
        {!compact && (
          <span aria-hidden="true" className="hidden truncate tracking-tight xl:block">
            {name}
          </span>
        )}
        {note && <span className="truncate">{note}</span>}
      </span>
    </>
  );
}
