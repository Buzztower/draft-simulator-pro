import { useEffect, useMemo, useReducer, useState } from 'react';
import { track } from '@/lib/analytics';
import { chooseCpuPick } from '@/lib/engine/cpuDraft';
import { incomingOffer } from '@/lib/engine/cpuTrade';
import {
  applyTrade,
  createDraft,
  currentSlot,
  isUserTeam,
  makePick,
  nextUserSlot,
  type DraftConfig,
  type DraftState,
  type TradeProposal,
} from '@/lib/engine/mockDraft';
import { replayDraft } from '@/lib/simulator/replay';
import type { SimProspect, Speed } from '@/lib/simulator/types';

const DELAY_MS: Record<Speed, number> = { slow: 2200, normal: 900, fast: 250, instant: 0 };
const STORAGE_KEY = 'dsp-draft-in-progress';

interface RoomState {
  draft: DraftState;
  paused: boolean;
  /** Picks where the user has already answered, or made a trade of their own. */
  answered: readonly number[];
  /** How many picks the last step made, for the announcement. */
  lastStep: number;
}

type Action =
  | { type: 'cpuPick' }
  | { type: 'simToNext' }
  | { type: 'draft'; prospectId: string }
  | { type: 'trade'; proposal: TradeProposal }
  | { type: 'declineOffer' }
  | { type: 'togglePause' }
  | { type: 'restore'; draft: DraftState };

function reduce(config: DraftConfig, state: RoomState, action: Action): RoomState {
  const { draft } = state;
  const slot = currentSlot(draft);
  if (action.type === 'restore') {
    return { ...state, draft: action.draft, lastStep: action.draft.picks.length };
  }
  if (!slot) return state;
  const answered = [...state.answered, slot.overall];
  const usersTurn = isUserTeam(config, slot.team);
  switch (action.type) {
    case 'cpuPick':
      if (usersTurn) return state;
      return {
        ...state,
        draft: makePick(config, draft, chooseCpuPick(config, draft)),
        lastStep: 1,
      };
    case 'simToNext': {
      let next = draft;
      for (let s: typeof slot | undefined = slot; s && !isUserTeam(config, s.team);) {
        next = makePick(config, next, chooseCpuPick(config, next));
        s = currentSlot(next);
      }
      const lastStep = next.picks.length - draft.picks.length;
      return { ...state, draft: next, paused: false, lastStep };
    }
    case 'draft':
      if (!usersTurn) return state;
      return { ...state, draft: makePick(config, draft, action.prospectId), lastStep: 1 };
    case 'trade':
      return { ...state, draft: applyTrade(config, draft, action.proposal), answered, lastStep: 0 };
    case 'declineOffer':
      return { ...state, answered };
    case 'togglePause':
      return { ...state, paused: !state.paused };
  }
}

/** The same draft picked up after a reload, or null. Bad or outdated saves are ignored. */
function readSaved(config: DraftConfig, draftKey: string): DraftState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved?.draftKey !== draftKey) return null;
    return replayDraft(config, saved.picks, saved.trades);
  } catch {
    return null;
  }
}

export function forgetSavedDraft() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage is blocked, so there is nothing to forget.
  }
}

export function useMockDraft(
  config: DraftConfig<SimProspect>,
  speed: Speed,
  draftKey: string,
  /** True while a dialog is open, so the board does not move under the user. */
  held: boolean,
) {
  const [state, dispatch] = useReducer(
    (current: RoomState, action: Action) => reduce(config, current, action),
    null,
    (): RoomState => ({ draft: createDraft(config), paused: false, answered: [], lastStep: 0 }),
  );
  const [ready, setReady] = useState(false);
  const { draft, paused, answered } = state;
  const slot = currentSlot(draft);
  const usersTurn = !!slot && isUserTeam(config, slot.team);

  const offer = useMemo(
    () => (slot && !answered.includes(slot.overall) ? incomingOffer(config, draft) : null),
    [config, draft, slot, answered],
  );

  // Runs after the first paint, because the server cannot see this browser's storage.
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = readSaved(config, draftKey);
      if (saved && saved.picks.length > 0) dispatch({ type: 'restore', draft: saved });
      else {
        const rounds = config.slots.at(-1)?.round ?? 0;
        track('mock_started', { teams: config.userTeams.length, rounds });
      }
      setReady(true);
    });
    return () => clearTimeout(timer);
  }, [config, draftKey]);

  useEffect(() => {
    if (!ready || draft.picks.length + draft.trades.length === 0) return;
    try {
      const picks = draft.picks.map((pick) => pick.prospectId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ draftKey, picks, trades: draft.trades }));
    } catch {
      // Storage is full or blocked. The draft still works, it just will not survive a reload.
    }
  }, [ready, draft, draftKey]);

  const running = ready && !!slot && !usersTurn && !paused && !held && !offer;
  useEffect(() => {
    if (!running) return;
    const next: Action = { type: speed === 'instant' ? 'simToNext' : 'cpuPick' };
    const timer = setTimeout(() => dispatch(next), DELAY_MS[speed]);
    return () => clearTimeout(timer);
  }, [running, speed, draft]);

  return {
    ...state,
    slot,
    usersTurn,
    offer,
    ready,
    nextUserPick: nextUserSlot(config, draft),
    dispatch,
  };
}
