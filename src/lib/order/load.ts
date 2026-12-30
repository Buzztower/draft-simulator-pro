/** The projected draft order as the public pages show it. Server only. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { unwrap } from '@/lib/admin/errors';
import type { TeamCode } from '@/lib/draft/teams';
import { DRAFT_YEAR } from '@/lib/draft/year';
import type { GameType, LeagueGame } from '@/lib/engine/draftOrder';
import baseline from './baseline.json';
import { buildStandings, type Standings } from './standings';

export interface OrderSlot {
  overall: number;
  round: number;
  pickInRound: number;
  /** Who picks. */
  team: TeamCode;
  /** Whose pick it was. */
  from: TeamCode;
  compensatory: boolean;
  projected: boolean;
}

export interface DraftOrder {
  slots: OrderSlot[];
  /** Null when no games are loaded. */
  standings: Standings | null;
  /** When the order last changed. */
  updatedAt: Date;
  projected: boolean;
}

type Row = Omit<OrderSlot, 'overall' | 'pickInRound'>;

export function assembleOrder(
  rows: readonly Row[],
  games: readonly LeagueGame[],
  updatedAt: Date,
): DraftOrder {
  const inRound = new Map<number, number>();
  return {
    slots: rows.map((row, index) => {
      const pickInRound = (inRound.get(row.round) ?? 0) + 1;
      inRound.set(row.round, pickInRound);
      return { ...row, overall: index + 1, pickInRound };
    }),
    standings: games.length > 0 ? buildStandings(games) : null,
    updatedAt,
    projected: rows.some((row) => row.projected),
  };
}

const score = (text: string) => (text === '' ? null : Number(text));

export function bundledOrder(): DraftOrder {
  return assembleOrder(
    baseline.slots.map((slot) => ({
      round: slot.round,
      team: slot.team as TeamCode,
      from: slot.from as TeamCode,
      compensatory: 'comp' in slot,
      projected: slot.projected ?? false,
    })),
    baseline.games.map((row) => {
      const [type, home, away, homeScore, awayScore] = row.split(':') as [
        GameType,
        string,
        string,
        string,
        string,
      ];
      return {
        gameType: type,
        home,
        away,
        homeScore: score(homeScore),
        awayScore: score(awayScore),
      };
    }),
    new Date(`${baseline.exportedOn}T12:00:00Z`),
  );
}

/** Same rule as the simulator: bundled data without a database, but a database error throws. */
export async function loadDraftOrder(): Promise<DraftOrder> {
  if (!PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) return bundledOrder();
  const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [slotResult, gameResult] = await Promise.all([
    supabase
      .from('draft_order_slots')
      .select('round, original_team, current_team, is_compensatory, is_projected, updated_at')
      .eq('season', DRAFT_YEAR)
      .order('overall_pick'),
    supabase
      .from('seasons_games')
      .select('game_type, home_team, away_team, home_score, away_score')
      .eq('season', DRAFT_YEAR - 1)
      .order('game_id'),
  ]);
  const slots = unwrap(slotResult);
  if (slots.length === 0) return bundledOrder();
  return assembleOrder(
    slots.map((s) => ({
      round: s.round,
      team: s.current_team,
      from: s.original_team,
      compensatory: s.is_compensatory,
      projected: s.is_projected,
    })),
    unwrap(gameResult).map((g) => ({
      gameType: g.game_type,
      home: g.home_team,
      away: g.away_team,
      homeScore: g.home_score,
      awayScore: g.away_score,
    })),
    new Date(Math.max(...slots.map((s) => Date.parse(s.updated_at)))),
  );
}

export const formatDate = (date: Date) =>
  date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/New_York',
  });
