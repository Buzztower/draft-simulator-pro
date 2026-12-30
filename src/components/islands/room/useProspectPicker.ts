import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Position } from '@/lib/draft/display';
import type { SimProspect } from '@/lib/simulator/types';

interface PickerOptions {
  /** True when the user is on the clock. */
  canDraft: boolean;
  onDraft: (prospectId: string) => void;
  onTrade: () => void;
  /** The slash key was pressed, so the search box has to be on screen. */
  onSearchKey: () => void;
}

/**
 * Search, filter and the marked player, plus the draft room's keyboard: / to search, arrows
 * or J and K to move, Enter to draft, T to trade.
 */
export function useProspectPicker(available: SimProspect[], options: PickerOptions) {
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<Position | null>(null);
  const [wanted, setWanted] = useState<string>();
  const searchRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return available.filter(
      (p) =>
        (!position || p.position === position) &&
        words.every((word) => `${p.name} ${p.school} ${p.position}`.toLowerCase().includes(word)),
    );
  }, [available, search, position]);
  // Falls back to the best match when the player you had marked is drafted or filtered out.
  const target = matches.find((p) => p.id === wanted) ?? matches[0];

  const clear = useCallback(() => {
    setSearch('');
    setWanted(undefined);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open]')
      ) {
        return;
      }
      const from = event.target as HTMLElement;
      const searching = from === searchRef.current;
      if (!searching && from.closest('input, select, textarea')) return;
      const move = (by: number) => {
        event.preventDefault();
        const index = matches.findIndex((p) => p.id === target?.id) + by;
        setWanted(matches[Math.max(0, Math.min(matches.length - 1, index))]?.id);
      };
      if (event.key === 'ArrowDown' || (event.key === 'j' && !searching)) move(1);
      else if (event.key === 'ArrowUp' || (event.key === 'k' && !searching)) move(-1);
      else if (event.key === 'Escape' && searching) {
        setSearch('');
        searchRef.current?.blur();
      } else if (event.key === 'Enter') {
        // Enter on a focused control presses that control.
        if (from.closest('button, a, summary') || !options.canDraft || !target || event.repeat) {
          return;
        }
        event.preventDefault();
        options.onDraft(target.id);
      } else if (searching) return;
      else if (event.key === '/') {
        event.preventDefault();
        options.onSearchKey();
        // The panel may have been hidden, so wait until it can take focus.
        requestAnimationFrame(() => searchRef.current?.focus());
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        options.onTrade();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return {
    target,
    clear,
    /** Everything ProspectPanel needs from here. */
    panelProps: {
      prospects: matches,
      targetId: target?.id,
      search,
      position,
      searchRef,
      onSearch: setSearch,
      onPosition: setPosition,
      onTarget: setWanted,
    },
  };
}
