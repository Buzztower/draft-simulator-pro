/** Saving and opening mocks. Server only. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { SUPABASE_SECRET_KEY } from 'astro:env/server';
import { ApiError, unwrap } from '@/lib/admin/errors';
import { IllegalMove } from '@/lib/engine/mockDraft';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { toSlots } from './baseline';
import { loadSimulatorData } from './data';
import { buildConfig, replayDraft } from './replay';
import type { Regrade } from './regrades';
import { buildReport, type MockReport } from './report';
import type { SaveMockInput } from './schemas';
import type { MockSettings } from './types';

export const SLUG = /^[A-Za-z0-9_-]{8,32}$/;

/** 60 random bits: short enough to share, far too many to guess. */
function newSlug(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (byte) => alphabet[byte % 64]).join('');
}

/** Replays the draft against our own data, grades it, and stores it for this user. */
export async function saveMock(userId: string, input: SaveMockInput): Promise<string> {
  if (!SUPABASE_SECRET_KEY) throw new ApiError(503, 'Saving mocks is not set up yet.');
  const { settings, picks, trades } = input;
  const data = await loadSimulatorData();
  const config = buildConfig(settings, { ...data, slots: toSlots(input.slots) });
  if (config.slots.length !== input.slots.length || picks.length !== input.slots.length) {
    throw new ApiError(422, 'This draft is not finished.');
  }

  let report: MockReport;
  try {
    report = buildReport(config, replayDraft(config, picks, trades), settings.rounds);
  } catch (error) {
    if (!(error instanceof IllegalMove)) throw error;
    throw new ApiError(422, `This draft could not be checked. ${error.message}.`);
  }

  const live = data.slots.filter((slot) => slot.round <= settings.rounds);
  const orderIsLive =
    live.length === config.slots.length &&
    live.every((slot, i) => slot.team === config.slots[i]!.team);
  const slug = newSlug();
  const { error } = await createSupabaseAdminClient()
    .from('mocks')
    .insert({
      slug,
      user_id: userId,
      draft_year: report.draftYear,
      user_teams: report.teams,
      rounds: report.rounds,
      // order_is_live is false when the draft order changed mid-mock, or was made up.
      settings_json: { ...settings, order_is_live: orderIsLive },
      picks_json: report.picks,
      trades_json: report.trades,
      grade_letter: report.overall?.letter ?? null,
      grade_score: report.overall?.score ?? null,
      grade_breakdown_json: { rows: report.overall?.breakdown ?? [], teams: report.teamGrades },
    });
  if (error) throw error;
  return slug;
}

export interface SharedMock {
  report: MockReport;
  settings: MockSettings;
  /** One for each NFL season since that draft, oldest first. */
  regrades: Regrade[];
}

export async function loadSharedMock(slug: string): Promise<SharedMock | null> {
  if (!SLUG.test(slug) || !PUBLIC_SUPABASE_URL || !PUBLIC_SUPABASE_PUBLISHABLE_KEY) return null;
  const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const row = unwrap(await supabase.rpc('get_shared_mock', { p_slug: slug }));
  if (!row) return null;
  return {
    settings: row.settings_json,
    regrades: row.regrades,
    report: {
      draftYear: row.draft_year,
      teams: row.user_teams,
      rounds: row.rounds,
      overall: row.grade_letter && {
        letter: row.grade_letter,
        score: row.grade_score,
        breakdown: row.grade_breakdown_json.rows,
      },
      teamGrades: row.grade_breakdown_json.teams,
      picks: row.picks_json,
      trades: row.trades_json,
    },
  };
}
