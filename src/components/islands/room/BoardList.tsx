import { memo, useEffect, useRef } from 'react';
import { PickCard } from '@/components/ui/PickCard';
import type { Slot } from '@/lib/engine/mockDraft';
import type { SimProspect } from '@/lib/simulator/types';

const BoardRow = memo(function BoardRow(props: {
  slot: Slot;
  player?: SimProspect;
  onTheClock: boolean;
  mine?: boolean;
}) {
  const { slot, player, onTheClock, mine } = props;
  return (
    <PickCard
      {...slot}
      player={player && { ...player, boardRank: player.rank }}
      onTheClock={onTheClock}
      mine={mine}
    />
  );
});

interface BoardProps {
  slots: readonly Slot[];
  /** The pick on the clock. */
  current: number;
  playerAt: (slot: Slot) => SimProspect | undefined;
}

/** Every pick. Scrolls its panel, never the page, so the pick on the clock stays in view. */
export function BoardList({
  slots,
  current,
  playerAt,
  isMine,
}: BoardProps & { isMine: (slot: Slot) => boolean }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const row = list.current?.children[current - 1] as HTMLElement | undefined;
    const panel = list.current?.parentElement;
    if (row && panel) panel.scrollTop = row.offsetTop - panel.clientHeight / 3;
  }, [current]);
  return (
    <ol ref={list} className="grid gap-2">
      {slots.map((slot) => (
        <li
          key={slot.overall}
          className="[contain-intrinsic-size:auto_5rem] [content-visibility:auto]"
        >
          <BoardRow
            slot={slot}
            player={playerAt(slot)}
            onTheClock={slot.overall === current}
            mine={isMine(slot)}
          />
        </li>
      ))}
    </ol>
  );
}

/** Only the user's own picks. */
export function MyPicks({ slots, current, playerAt }: BoardProps) {
  return (
    <ol className="grid gap-2">
      {slots.map((slot) => (
        <li key={slot.overall}>
          <BoardRow slot={slot} player={playerAt(slot)} onTheClock={slot.overall === current} />
        </li>
      ))}
    </ol>
  );
}
