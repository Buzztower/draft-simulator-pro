import { getTeam, type TeamCode } from '@/lib/draft/teams';

interface TeamBadgeProps {
  code: TeamCode;
  /** Shows the plain team name beside the code. */
  showName?: boolean;
}

export function TeamBadge({ code, showName = false }: TeamBadgeProps) {
  const team = getTeam(code);
  const fullName = `${team.city} ${team.name}`;
  return (
    <span className="inline-flex items-center gap-2.5">
      <abbr
        title={fullName}
        className="inline-flex h-7 w-13 shrink-0 items-center justify-center border-l-3 bg-elevated font-mono text-data font-medium no-underline"
        style={{ borderLeftColor: team.accent }}
      >
        {code}
      </abbr>
      {showName && <span className="text-label">{fullName}</span>}
    </span>
  );
}
