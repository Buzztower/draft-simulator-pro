import { PositionPill } from '@/components/ui/PositionPill';
import { NEED_LABELS, type NeedPosition } from '@/lib/draft/needs';
import { getTeam, type TeamCode } from '@/lib/draft/teams';

/** What a team still needs, most urgent first, and its cap space. */
export function TeamNeedsList({
  team,
  needs,
  cap,
}: {
  team: TeamCode;
  needs: { position: NeedPosition; level: number }[];
  cap: number | null;
}) {
  return (
    <>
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
    </>
  );
}
