/** Records and tiebreaker facts to show beside the draft order. The order itself comes from the engine. */
import { TEAMS, type TeamCode } from '@/lib/draft/teams';
import { League, type LeagueGame, type Tier } from '@/lib/engine/draftOrder';

export interface Standing {
  wins: number;
  losses: number;
  ties: number;
  /** Combined winning percentage of every opponent on the schedule, 0 to 1. */
  sos: number;
  tier: Tier;
  /** Teams with the same record and playoff result, which the tiebreakers then separate. */
  tiedWith: TeamCode[];
}
export type Standings = Record<TeamCode, Standing>;

export function buildStandings(games: readonly LeagueGame[]): Standings {
  const records = new Map(TEAMS.map((t) => [t.code as string, { wins: 0, losses: 0, ties: 0 }]));
  for (const game of games) {
    const { home, away, homeScore, awayScore } = game;
    if (game.gameType !== 'REG' || homeScore === null || awayScore === null) continue;
    const [h, a] = [records.get(home)!, records.get(away)!];
    if (homeScore === awayScore) {
      h.ties++;
      a.ties++;
    } else {
      (homeScore > awayScore ? h : a).wins++;
      (homeScore > awayScore ? a : h).losses++;
    }
  }
  const ranked = new League(TEAMS, games).firstRound();
  return Object.fromEntries(
    ranked.map(({ code, sos, tier, winPct }) => [
      code,
      {
        ...records.get(code)!,
        sos,
        tier,
        tiedWith: ranked
          .filter((o) => o.code !== code && o.winPct === winPct && o.tier === tier)
          .map((o) => o.code),
      },
    ]),
  ) as Standings;
}

export const formatRecord = ({ wins, losses, ties }: Standing) =>
  [wins, losses, ...(ties > 0 ? [ties] : [])].join('-');

/** .512, the way winning percentages are written. */
export const formatPct = (value: number) => (value >= 1 ? '1.000' : value.toFixed(3).slice(1));
