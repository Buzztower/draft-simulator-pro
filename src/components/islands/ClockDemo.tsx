import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ClockTimer } from '@/components/ui/ClockTimer';

const TOTAL = 25;

/** Runs a short clock so the amber and red changes can be seen live on /style-guide. */
export function ClockDemo() {
  const [seconds, setSeconds] = useState(TOTAL);
  const [running, setRunning] = useState(false);
  const active = running && seconds > 0;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [active]);

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="w-full max-w-xl">
        <ClockTimer seconds={seconds} total={TOTAL} paused={!running} />
      </div>
      <div className="flex gap-2">
        <Button onClick={() => setRunning(!running)} disabled={seconds === 0}>
          {active ? 'Pause clock' : 'Start clock'}
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            setSeconds(TOTAL);
            setRunning(false);
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
