import { useEffect, useRef, useState, type Ref } from 'react';
import { PositionPill } from '@/components/ui/PositionPill';
import { toneText } from '@/components/ui/tones';
import { POSITIONS, valueDelta, type Position } from '@/lib/draft/display';
import type { SimProspect } from '@/lib/simulator/types';
import { formatHeight } from './format';

const ROW = 56;
const OVERSCAN = 6;
/** Enough rows for the server's first paint. The real height is measured in the browser. */
const FIRST_PAINT_HEIGHT = 900;

export interface ProspectPanelProps {
  /** Already filtered, in board order. */
  prospects: SimProspect[];
  targetId: string | undefined;
  /** The user's next pick, which each player's value is measured against. */
  atPick: number | undefined;
  /** Positions the team on screen wants most. */
  topNeeds: ReadonlySet<Position>;
  search: string;
  position: Position | null;
  searchRef: Ref<HTMLInputElement>;
  onSearch: (value: string) => void;
  onPosition: (value: Position | null) => void;
  onTarget: (id: string) => void;
  onDetails: (prospect: SimProspect) => void;
}

function ValueAt({
  overall,
  rank,
  className,
}: {
  overall: number;
  rank: number;
  className: string;
}) {
  const { label, tone } = valueDelta(overall, rank);
  // Red falls short of AA on the selected row, so a reach reads as plain text.
  const color = tone === 'red' ? 'text-secondary' : toneText[tone];
  return (
    <span className={`font-mono text-data whitespace-nowrap tabular-nums ${className} ${color}`}>
      {label}
    </span>
  );
}

export function ProspectPanel(props: ProspectPanelProps) {
  const { prospects, targetId, atPick, topNeeds, onTarget, onDetails, searchRef } = props;
  const list = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(FIRST_PAINT_HEIGHT);

  useEffect(() => {
    const element = list.current!;
    const observer = new ResizeObserver(() => {
      if (element.clientHeight > 0) setHeight(element.clientHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A new search or filter starts from the top of its own results.
  useEffect(() => {
    list.current!.scrollTop = 0;
  }, [props.search, props.position]);

  // Keeps the target in view when the arrow keys move it.
  const targetIndex = prospects.findIndex((prospect) => prospect.id === targetId);
  const lastTarget = useRef(targetId);
  useEffect(() => {
    if (lastTarget.current === targetId) return;
    lastTarget.current = targetId;
    const element = list.current!;
    const at = targetIndex * ROW;
    if (targetIndex < 0) return;
    if (at < element.scrollTop) element.scrollTop = at;
    else if (at + ROW > element.scrollTop + element.clientHeight) {
      element.scrollTop = at + ROW - element.clientHeight;
    }
  }, [targetId, targetIndex]);

  const measured = prospects.some((prospect) => prospect.heightIn || prospect.forty);
  const from = Math.max(0, Math.min(Math.floor(top / ROW), prospects.length - 1) - OVERSCAN);
  const to = Math.min(prospects.length, Math.ceil((top + height) / ROW) + OVERSCAN);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <input
        ref={searchRef}
        type="search"
        aria-label="Search prospects by name, school or position"
        placeholder="Search name or school"
        value={props.search}
        onChange={(event) => props.onSearch(event.target.value)}
        className="min-h-11 w-full shrink-0 rounded-sm border border-border-strong bg-surface px-3 text-base transition-colors hover:border-secondary @4xl:text-label"
      />
      <div
        role="group"
        aria-label="Filter by position"
        className="-mx-4 flex shrink-0 gap-1 overflow-x-auto px-4 py-1.5"
      >
        {[null, ...POSITIONS].map((position) => (
          <button
            key={position ?? 'all'}
            type="button"
            aria-pressed={position === props.position}
            onClick={() => props.onPosition(position)}
            className="min-h-11 min-w-11 shrink-0 rounded-sm px-2 font-mono text-data font-medium text-secondary transition-colors hover:bg-hover hover:text-primary aria-pressed:bg-primary aria-pressed:text-canvas"
          >
            {position ?? 'All'}
          </button>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="hidden shrink-0 items-center gap-3 pt-2 pr-16 pb-1.5 pl-2.5 text-xs text-secondary @4xl:flex"
      >
        <span className="w-8 text-right">Rank</span>
        <span className="w-11">Pos</span>
        <span className="w-52">Player</span>
        <span className="flex-1">School</span>
        {measured && <span className="w-36 text-right">Ht, wt, 40</span>}
        {atPick && <span className="w-24 text-right">At pick {atPick}</span>}
      </div>
      <div
        ref={list}
        onScroll={(event) => setTop(event.currentTarget.scrollTop)}
        className="relative min-h-0 flex-1 overflow-y-auto border-t border-border"
      >
        {prospects.length === 0 ? (
          <p className="py-6 text-label text-secondary">
            No available prospects match. Clear the search or choose another position.
          </p>
        ) : (
          <ul className="relative" style={{ height: prospects.length * ROW }}>
            {prospects.slice(from, to).map((prospect, offset) => (
              <li
                key={prospect.id}
                aria-setsize={prospects.length}
                aria-posinset={from + offset + 1}
                className="absolute inset-x-0 flex border-b border-border transition-colors hover:bg-surface has-aria-pressed:bg-elevated"
                style={{ height: ROW, top: (from + offset) * ROW }}
              >
                <button
                  type="button"
                  aria-pressed={prospect.id === targetId}
                  onClick={() => onTarget(prospect.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 border-l-2 border-transparent pr-2 pl-2 text-left -outline-offset-2! transition-colors aria-pressed:border-cyan"
                >
                  <span className="w-8 shrink-0 text-right font-mono text-data text-secondary tabular-nums">
                    {prospect.rank}
                  </span>
                  <PositionPill position={prospect.position} />
                  <span className="min-w-0 flex-1 @4xl:flex @4xl:items-baseline @4xl:gap-3">
                    <span className="block truncate font-display text-xl leading-tight font-semibold @4xl:w-52 @4xl:shrink-0">
                      {prospect.name}
                    </span>
                    <span className="block truncate text-label text-secondary @4xl:flex-1">
                      {prospect.school}
                      {atPick && (
                        <ValueAt
                          overall={atPick}
                          rank={prospect.rank}
                          className="ml-2 @4xl:hidden"
                        />
                      )}
                      {topNeeds.has(prospect.position) && (
                        <span className="ml-2 font-medium text-emerald @4xl:ml-4">Top need</span>
                      )}
                    </span>
                  </span>
                  {measured && (
                    <span className="hidden w-36 text-right font-mono text-data text-secondary tabular-nums @4xl:inline">
                      {formatHeight(prospect.heightIn)} {prospect.weightLb}{' '}
                      {prospect.forty?.toFixed(2)}
                    </span>
                  )}
                  {atPick && (
                    <ValueAt
                      overall={atPick}
                      rank={prospect.rank}
                      className="hidden w-24 shrink-0 text-right @4xl:block"
                    />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Info on ${prospect.name}`}
                  onClick={() => onDetails(prospect)}
                  className="w-14 shrink-0 text-label font-medium text-cyan -outline-offset-2! transition-colors hover:bg-hover"
                >
                  Info
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
