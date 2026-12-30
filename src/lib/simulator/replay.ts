import { evaluateTrade } from '@/lib/engine/cpuTrade';
import {
  applyTrade,
  createDraft,
  IllegalMove,
  makePick,
  type CompletedTrade,
  type DraftConfig,
  type DraftState,
} from '@/lib/engine/mockDraft';
import type { MockSettings, SimProspect, SimulatorData } from './types';

export function buildConfig(
  settings: MockSettings,
  data: Pick<SimulatorData, 'slots' | 'prospects' | 'teams'>,
): DraftConfig<SimProspect> {
  return {
    seed: settings.seed,
    chaos: settings.chaos,
    userTeams: settings.teams,
    slots: data.slots.filter((slot) => slot.round <= settings.rounds),
    prospects: data.prospects,
    needs: Object.fromEntries(
      data.teams.map((team) => [team.code, { ...team.needs, ...settings.needs[team.code] }]),
    ),
  };
}

/**
 * Plays recorded picks and trades again from the start. Throws IllegalMove if any pick is not
 * allowed, or if a CPU team would not have agreed to a trade.
 */
export function replayDraft(
  config: DraftConfig,
  picks: readonly string[],
  trades: readonly CompletedTrade[],
): DraftState {
  let state = createDraft(config);
  let done = 0;
  const tradeAt = (overall: number) => {
    for (let trade = trades[done]; trade?.atPick === overall; trade = trades[++done]) {
      if (evaluateTrade(config, state, trade).reaction !== 'accepts') {
        throw new IllegalMove(`${trade.cpuTeam} would not agree to that trade`);
      }
      state = applyTrade(config, state, trade);
    }
  };
  picks.forEach((id, index) => {
    tradeAt(index + 1);
    state = makePick(config, state, id);
  });
  tradeAt(picks.length + 1);
  if (done !== trades.length) throw new IllegalMove('The trades are out of order');
  return state;
}
