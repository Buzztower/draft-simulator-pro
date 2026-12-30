import { gradeTone, type Grade } from '@/lib/draft/display';
import { toneFill, toneText } from './tones';

export interface GradeBreakdownRow {
  label: string;
  /** 0 to 100. */
  score: number;
  /** Share of the final grade, in percent. */
  weight: number;
}

type Size = 'md' | 'lg' | 'xl';

type GradeBadgeProps = {
  grade: Grade;
  /** xl is solid, for the one grade a page is about. */
  size?: Size;
  preview?: 'hover' | 'focus';
} & (
  | { breakdown?: undefined; id?: undefined }
  /** The id must be unique on the page: it links the badge to its popover. */
  | { breakdown: GradeBreakdownRow[]; id: string }
);

const sizes = {
  md: 'size-11 text-heading',
  lg: 'size-20 text-5xl',
  xl: 'size-28 text-7xl sm:size-44 sm:text-9xl',
};

function Stamp({ grade, size }: { grade: Grade; size: Size }) {
  const tone = gradeTone(grade);
  return (
    <span className={`grid place-items-center p-0.5 chamfer ${toneFill[tone]} ${sizes[size]}`}>
      <span
        className={`grid size-full place-items-center font-display leading-none font-bold transition-colors chamfer ${
          size === 'xl' ? 'text-canvas' : `bg-surface group-hover:bg-hover ${toneText[tone]}`
        }`}
      >
        {grade}
      </span>
    </span>
  );
}

export function GradeBadge({ grade, size = 'md', breakdown, id, preview }: GradeBadgeProps) {
  if (!breakdown) {
    return (
      <span className="inline-block">
        <span className="sr-only">Grade </span>
        <Stamp grade={grade} size={size} />
      </span>
    );
  }
  const tone = gradeTone(grade);
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        data-preview={preview}
        aria-label={`Grade ${grade}, show breakdown`}
        className="group inline-block align-top"
      >
        <Stamp grade={grade} size={size} />
      </button>
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={`Grade ${grade} breakdown`}
        className="anchored-popover w-72 border border-border-strong bg-elevated p-4 text-primary"
      >
        <p className="font-semibold">How this grade adds up</p>
        <dl className="mt-3 grid gap-3">
          {breakdown.map((row) => (
            <div key={row.label} className="grid grid-cols-[1fr_auto] gap-x-3 text-label">
              <dt>
                {row.label} <span className="text-secondary">({row.weight}%)</span>
              </dt>
              <dd className="font-mono text-data tabular-nums">{row.score}</dd>
              <span aria-hidden="true" className="col-span-2 mt-1.5 h-1 bg-canvas">
                <span
                  className={`block h-full ${toneFill[tone]}`}
                  style={{ width: `${row.score}%` }}
                />
              </span>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
