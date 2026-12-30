import type { Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';
import type { Slot } from '@/lib/engine/mockDraft';
import baseline from './baseline.json';
import type { SimProspect, SimulatorData } from './types';

/** Numbers each pick within its round. */
export function toSlots(rows: readonly { round: number; team: TeamCode }[]): Slot[] {
  const inRound = new Map<number, number>();
  return rows.map(({ round, team }, index) => {
    const pickInRound = (inRound.get(round) ?? 0) + 1;
    inRound.set(round, pickInRound);
    return { overall: index + 1, round, pickInRound, team };
  });
}

export function loadBaseline(): SimulatorData {
  const seen = new Map<string, number>();
  return {
    source: 'bundled',
    teams: baseline.teams as SimulatorData['teams'],
    slots: toSlots(
      baseline.slots.map((row) => {
        const [round, team] = row.split(':');
        return { round: Number(round), team: team as TeamCode };
      }),
    ),
    prospects: baseline.prospects.map((row, index): SimProspect => {
      const [position, name, school] = row.split('|') as [Position, string, string];
      const positionRank = (seen.get(position) ?? 0) + 1;
      seen.set(position, positionRank);
      const id = `baseline-${index + 1}`;
      return { id, rank: index + 1, name, position, school, positionRank, placeholder: true };
    }),
  };
}
