/** Invented players and values for /style-guide. Never use these in the simulator. */
import type { PickCardProps, PickedPlayer } from '@/components/ui/PickCard';
import type { TeamCode } from './teams';

export const SAMPLE_BREAKDOWN = [
  { label: 'Board value', score: 91, weight: 40 },
  { label: 'Team need', score: 84, weight: 30 },
  { label: 'Positional value', score: 88, weight: 15 },
  { label: 'Trades', score: 72, weight: 15 },
];

export const SAMPLE_USER_TEAM: TeamCode = 'DET';

export const SAMPLE_PICKS: PickCardProps[] = [
  { team: 'NYJ', player: { name: 'Marcus Hale', position: 'QB', school: 'Oregon', boardRank: 2 } },
  { team: 'CLE', player: { name: 'Theo Branch', position: 'OT', school: 'Iowa', boardRank: 1 } },
  { team: 'LV', player: { name: 'Jalen Orr', position: 'WR', school: 'LSU', boardRank: 7 } },
  { team: 'TEN', player: { name: 'Isaac Dunn', position: 'EDGE', school: 'Utah', boardRank: 3 } },
  { team: 'NO', player: { name: 'Cole Whitaker', position: 'CB', school: 'Texas', boardRank: 5 } },
  { team: 'DET' },
  { team: 'ARI' },
  { team: 'CAR' },
  { team: 'DAL' },
  { team: 'SEA' },
].map(
  (pick, index) =>
    ({ ...pick, overall: index + 1, round: 1, pickInRound: index + 1 }) as PickCardProps,
);

export const SAMPLE_PROSPECTS: PickedPlayer[] = [
  { name: 'Andre Kessler', position: 'EDGE', school: 'Penn State', boardRank: 4 },
  { name: 'Bryce Tolliver', position: 'CB', school: 'Ohio State', boardRank: 6 },
  { name: 'Devin Marsh', position: 'OT', school: 'Alabama', boardRank: 8 },
  { name: 'Roman Ellery', position: 'S', school: 'Notre Dame', boardRank: 9 },
  { name: 'Caleb Nwosu', position: 'DT', school: 'Georgia', boardRank: 10 },
  { name: 'Eli Strand', position: 'TE', school: 'Michigan', boardRank: 11 },
  { name: 'Trey Lockhart', position: 'WR', school: 'Washington', boardRank: 12 },
  { name: 'Owen Pryor', position: 'IOL', school: 'Wisconsin', boardRank: 13 },
  { name: 'Darius Vance', position: 'LB', school: 'Clemson', boardRank: 14 },
  { name: 'Malik Sorrell', position: 'RB', school: 'Boise State', boardRank: 15 },
  { name: 'Quinn Aldridge', position: 'QB', school: 'Tennessee', boardRank: 16 },
  { name: 'Noah Fairbanks', position: 'OT', school: 'Miami', boardRank: 17 },
];
