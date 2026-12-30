import type { Chaos } from '@/lib/engine/mockDraft';
import { CHAOS_LEVELS } from '@/lib/simulator/types';

const COPY: Record<Chaos, { label: string; help: string }> = {
  realistic: { label: 'Realistic', help: 'Teams stick close to the board and their needs.' },
  balanced: { label: 'Balanced', help: 'A few surprises every round.' },
  wild: { label: 'Wild', help: 'Big reaches, long slides and plenty of trade calls.' },
};

/** How unpredictable the CPU teams are. */
export function ChaosSlider({
  value,
  onChange,
}: {
  value: Chaos;
  onChange: (value: Chaos) => void;
}) {
  return (
    <div>
      <label htmlFor="chaos" className="flex justify-between text-label font-medium">
        <span className="text-secondary">Chaos</span>
        <span aria-hidden="true">{COPY[value].label}</span>
      </label>
      <input
        id="chaos"
        type="range"
        min={0}
        max={CHAOS_LEVELS.length - 1}
        value={CHAOS_LEVELS.indexOf(value)}
        aria-valuetext={COPY[value].label}
        aria-describedby="chaos-help"
        onChange={(event) => onChange(CHAOS_LEVELS[Number(event.target.value)]!)}
        className="h-11 w-full cursor-pointer accent-cyan"
      />
      <p id="chaos-help" className="text-label text-secondary">
        {COPY[value].help}
      </p>
    </div>
  );
}
