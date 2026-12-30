import { clockTone, formatClock } from '@/lib/draft/display';
import { toneFill, toneText } from './tones';

export interface ClockTimerProps {
  /** Seconds left. The caller owns the ticking, so rooms can drive this from a server deadline. */
  seconds: number;
  /** Length of the full clock, used for the bar. */
  total: number;
  paused?: boolean;
  /** For a bar already filled with the clock's color: everything takes the text color instead. */
  onAccent?: boolean;
}

/** Changes only at the thresholds, so screen readers are not read every second. */
const announcements = { emerald: '', amber: 'Under 20 seconds left', red: 'Under 10 seconds left' };

/** Fills its container: stacked when narrow, digits beside a long bar when wide. */
export function ClockTimer({ seconds, total, paused = false, onAccent = false }: ClockTimerProps) {
  const tone = clockTone(seconds);
  const expired = seconds <= 0;
  const color = paused ? 'neutral' : tone;
  const share = total > 0 ? Math.min(1, Math.max(0, seconds / total)) : 0;
  return (
    <div className="@container w-full min-w-36">
      <div className="@md:flex @md:items-center @md:gap-6">
        <div className="flex items-baseline justify-between gap-3">
          <p
            role="timer"
            aria-label="Time left"
            className={`font-mono text-3xl leading-none font-medium tabular-nums transition-colors @md:text-5xl ${onAccent ? '' : toneText[color]} ${
              tone === 'red' && !paused && !expired ? 'animate-urgent' : ''
            }`}
          >
            {formatClock(seconds)}
          </p>
          {paused && <p className="text-label leading-none text-secondary">Paused</p>}
        </div>
        <div
          aria-hidden="true"
          className="mt-2 h-2 border-r border-border-strong yard-ticks @md:mt-0 @md:h-5 @md:flex-1"
        >
          <div
            className={`h-1/2 origin-left transition ${onAccent ? 'bg-current' : toneFill[color]}`}
            style={{ transform: `scaleX(${share})` }}
          />
        </div>
      </div>
      <p aria-live="polite" className="sr-only">
        {paused ? '' : expired ? 'Time is up' : announcements[tone]}
      </p>
    </div>
  );
}
