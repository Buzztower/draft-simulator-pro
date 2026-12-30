import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ChaosSlider } from '@/components/ui/ChaosSlider';
import { Choices } from '@/components/ui/Choices';
import { Field, Input } from '@/components/ui/Field';
import { track } from '@/lib/analytics';
import type { Chaos } from '@/lib/engine/mockDraft';
import { MAX_NAME, MAX_ROOM_NAME, ROOM_TIMERS, timerLabel, type RoomMode } from '@/lib/rooms/types';
import { ensureSession, post } from './api';

const MODE_HELP = {
  live: 'Everyone is here at once. When the clock runs out, the CPU picks for you.',
  slow: 'Drop in when it is your turn. The draft can run over days.',
};

export function RoomSetup({ name: savedName }: { name: string }) {
  const [rounds, setRounds] = useState(3);
  const [mode, setMode] = useState<RoomMode>('live');
  const [timerSec, setTimerSec] = useState<number>(60);
  const [chaos, setChaos] = useState<Chaos>('balanced');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const create = async (form: FormData) => {
    setBusy(true);
    setProblem(null);
    try {
      await ensureSession();
      const { code } = await post<{ code: string }>('', {
        name: form.get('room'),
        displayName: form.get('name'),
        rounds,
        mode,
        timerSec,
        chaos,
      });
      track('room_created', { mode, rounds });
      location.assign(`/room/${code}`);
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void create(new FormData(event.currentTarget));
      }}
      className="grid gap-8"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Room name">
          <Input name="room" required maxLength={MAX_ROOM_NAME} placeholder="Sunday night mock" />
        </Field>
        <Field label="Your name">
          <Input
            name="name"
            required
            maxLength={MAX_NAME}
            defaultValue={savedName}
            autoComplete="nickname"
          />
        </Field>
      </div>
      <Choices
        legend="Rounds"
        name="rounds"
        options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: String(n) }))}
        value={rounds}
        onChange={setRounds}
      />
      <div>
        <Choices
          legend="Draft type"
          name="mode"
          options={[
            { value: 'live', label: 'Live' },
            { value: 'slow', label: 'Slow' },
          ]}
          value={mode}
          onChange={(next) => {
            setMode(next);
            setTimerSec(ROOM_TIMERS[next][1]);
          }}
        />
        <p className="mt-2 text-label text-secondary">{MODE_HELP[mode]}</p>
      </div>
      <Choices
        legend="Time per pick"
        name="timer"
        options={ROOM_TIMERS[mode].map((value) => ({ value, label: timerLabel(value) }))}
        value={timerSec}
        onChange={setTimerSec}
      />
      <ChaosSlider value={chaos} onChange={setChaos} />
      <div>
        {problem && (
          <p role="alert" className="mb-3 text-label text-red">
            {problem}
          </p>
        )}
        <Button type="submit" variant="primary" className="min-h-12 w-full" disabled={busy}>
          {busy ? 'Opening the room' : 'Open the room'}
        </Button>
      </div>
    </form>
  );
}
