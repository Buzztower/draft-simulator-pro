/** Test helpers: the bundled 2027 data as a draft, and a way to play one through. */
import type { TeamCode } from '@/lib/draft/teams';
import { loadBaseline } from '@/lib/simulator/baseline';
import type { SimProspect } from '@/lib/simulator/types';
import { chooseCpuPick } from './cpuDraft';
import {
  createDraft,
  currentSlot,
  makePick,
  type DraftAsset,
  type DraftConfig,
  type DraftState,
} from './mockDraft';

const data = loadBaseline();

export function testConfig(
  overrides: Partial<DraftConfig<SimProspect>> = {},
  rounds = 3,
): DraftConfig<SimProspect> {
  return {
    seed: 1,
    chaos: 'realistic',
    userTeams: ['DET'],
    slots: data.slots.filter((slot) => slot.round <= rounds),
    prospects: data.prospects,
    needs: Object.fromEntries(data.teams.map((team) => [team.code, team.needs])),
    ...overrides,
  };
}

/** CPU picks for everyone, stopping when `until` is on the clock. */
export function playTo(config: DraftConfig, until = Infinity, from = createDraft(config)) {
  let state: DraftState = from;
  for (let slot = currentSlot(state); slot && slot.overall < until; slot = currentSlot(state)) {
    state = makePick(config, state, chooseCpuPick(config, state));
  }
  return state;
}

export const pick = (overall: number): DraftAsset => ({ kind: 'current', overall });
export const future = (yearsAway: number, round: number, originalTeam: TeamCode): DraftAsset => ({
  kind: 'future',
  yearsAway,
  round,
  originalTeam,
});
