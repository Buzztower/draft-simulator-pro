import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { MAX_MESSAGE, type RoomMessage } from '@/lib/rooms/types';
import { post } from './api';

/** Chat, with what happened in the room in between. Fills the height it is given. */
export function RoomFeed({
  code,
  messages,
  refresh,
}: {
  code: string;
  messages: RoomMessage[];
  refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  /** False while someone is reading further up, so new messages do not pull them down. */
  const following = useRef(true);
  const last = messages.at(-1);

  useEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [last?.id]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setProblem(null);
    try {
      following.current = true;
      await post(`/${code}/messages`, { body });
      setDraft('');
      await refresh();
    } catch (error) {
      setProblem((error as Error).message);
    }
    setSending(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul
        ref={list}
        tabIndex={0}
        aria-label="Room messages"
        onScroll={({ currentTarget: el }) => {
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2 text-label -outline-offset-2!"
      >
        {messages.length === 0 && <li className="text-secondary">No messages yet.</li>}
        {messages.map((message) =>
          message.kind === 'chat' ? (
            <li key={message.id} className="py-1 break-words">
              <span className="font-semibold">{message.author}</span>{' '}
              <span className="text-secondary">{message.body}</span>
            </li>
          ) : (
            <li key={message.id} className="border-l-2 border-border-strong py-1 pl-2.5">
              {message.body}
            </li>
          ),
        )}
      </ul>
      <p aria-live="polite" className="sr-only">
        {last ? `${last.author ? `${last.author}: ` : ''}${last.body}` : ''}
      </p>
      {problem && (
        <p role="alert" className="py-1 text-label text-red">
          {problem}
        </p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="flex gap-2"
      >
        <Input
          aria-label="Message the room"
          placeholder="Message the room"
          value={draft}
          maxLength={MAX_MESSAGE}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" aria-disabled={sending}>
          Send
        </Button>
      </form>
    </div>
  );
}
