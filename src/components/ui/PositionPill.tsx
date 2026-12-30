import { positionUnit, type Position } from '@/lib/draft/display';

const units = {
  offense: { style: 'text-offense border-offense/45', label: 'offense' },
  defense: { style: 'text-defense border-defense/45', label: 'defense' },
  special: { style: 'text-special border-special/45', label: 'special teams' },
};

export function PositionPill({ position }: { position: Position }) {
  const unit = units[positionUnit(position)];
  return (
    <span
      className={`inline-flex h-6 min-w-11 items-center justify-center rounded-full border px-2 font-mono text-data font-medium ${unit.style}`}
    >
      {position}
      <span className="sr-only"> ({unit.label})</span>
    </span>
  );
}
