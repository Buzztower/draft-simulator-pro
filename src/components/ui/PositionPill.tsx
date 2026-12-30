import { positionUnit, type Position, type PositionGroup } from '@/lib/draft/display';

const units = {
  offense: { style: 'bg-offense', label: 'offense' },
  defense: { style: 'bg-defense', label: 'defense' },
  special: { style: 'bg-special', label: 'special teams' },
};

/** A solid block, like the colored magnets on a real draft board, so a column scans by unit. */
export function PositionPill({ position }: { position: Position | PositionGroup }) {
  const unit = units[positionUnit(position)];
  return (
    <span
      className={`inline-flex h-6 min-w-11 shrink-0 items-center justify-center rounded-xs px-1.5 font-mono text-data font-medium text-canvas ${unit.style}`}
    >
      {position}
      <span className="sr-only"> ({unit.label})</span>
    </span>
  );
}
