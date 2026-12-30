import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { track } from '@/lib/analytics';
import { MAX_NAME, type RoomInvite } from '@/lib/rooms/types';
import { ensureSession, post } from './api';

/** A name is all it takes to get in. */
export function JoinRoom(props: { code: string; mode: RoomInvite['mode']; name: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const join = async (displayName: FormDataEntryValue | null) => {
    setBusy(true);
    setProblem(null);
    try {
      await ensureSession();
      await post(`/${props.code}/join`, { displayName });
      track('room_joined', { mode: props.mode });
      location.reload();
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void join(new FormData(event.currentTarget).get('name'));
      }}
      className="grid gap-4"
    >
      <Field label="Your name">
        <Input
          name="name"
          required
          maxLength={MAX_NAME}
          defaultValue={props.name}
          autoComplete="nickname"
          aria-describedby={problem ? 'join-problem' : undefined}
          aria-invalid={!!problem}
        />
      </Field>
      {problem && (
        <p id="join-problem" role="alert" className="text-label text-red">
          {problem}
        </p>
      )}
      <Button type="submit" variant="primary" className="min-h-12" disabled={busy}>
        {busy ? 'Joining' : 'Join the room'}
      </Button>
    </form>
  );
}
