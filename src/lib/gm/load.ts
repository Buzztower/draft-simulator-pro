/** GM report cards for the public pages. Server only. */
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from 'astro:env/client';
import { unwrap } from '@/lib/admin/errors';
import { GM_SLUG, type GmReport, type GmSummary } from './report';

const bundled = async () =>
  (await import('./baseline.json')).default.reports as unknown as GmReport[];

const connect = () =>
  PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ? createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

const SUMMARY = ['name', 'active', 'tenures', 'lastComplete', 'settled', 'all']
  .map((key) => `${key}:report_json->${key}`)
  .join(', ');

/** Same rule as the draft order: bundled grades without a database, but a database error throws. */
export async function loadGms(): Promise<GmSummary[]> {
  const supabase = connect();
  if (!supabase) return bundled();
  const rows = unwrap(await supabase.from('gm_report_cards').select(`slug, ${SUMMARY}`));
  return rows.length > 0 ? (rows as unknown as GmSummary[]) : bundled();
}

export async function loadGm(slug: string): Promise<GmReport | null> {
  if (!GM_SLUG.test(slug)) return null;
  const supabase = connect();
  if (supabase) {
    const cards = supabase.from('gm_report_cards');
    const [row] = unwrap(await cards.select('report_json').eq('slug', slug));
    if (row) return row.report_json as GmReport;
    // Nobody by that name, unless the table has not been filled yet.
    if (unwrap(await cards.select('slug').limit(1)).length > 0) return null;
  }
  return (await bundled()).find((gm) => gm.slug === slug) ?? null;
}
