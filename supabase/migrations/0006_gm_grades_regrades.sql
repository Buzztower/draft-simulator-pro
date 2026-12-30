-- Phase 7: GM grades and mock regrades. The pipeline writes all of this with the secret key.

-- start_season and end_season are the first and last drafts a person is credited with, which is
-- not always when they were hired or left.
alter table public.gm_tenures
  add column slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column is_active boolean not null default false,
  add column authority text not null check (authority in ('stated', 'title', 'unclear')),
  add column announcement_url text;
create index gm_tenures_slug_idx on public.gm_tenures (slug);

-- What /gm-grades and /gm-grades/[slug] show, one document per person. gm_grades_cache holds the
-- same grades by tenure and class, for queries.
create table public.gm_report_cards (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  report_json jsonb not null check (jsonb_typeof(report_json) = 'object'),
  computed_at timestamptz not null default now()
);
alter table public.gm_report_cards enable row level security;
create policy "Public read" on public.gm_report_cards
  for select to anon, authenticated using (true);
revoke all on public.gm_report_cards from anon, authenticated;
grant select on public.gm_report_cards to anon, authenticated;
grant select, insert, update, delete on public.gm_report_cards to service_role;

-- A shared mock now carries its regrades, oldest first.
create or replace function public.get_shared_mock(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'draft_year', m.draft_year,
    'user_teams', m.user_teams,
    'rounds', m.rounds,
    'settings_json', m.settings_json,
    'picks_json', m.picks_json,
    'trades_json', m.trades_json,
    'grade_letter', m.grade_letter,
    'grade_score', m.grade_score,
    'grade_breakdown_json', m.grade_breakdown_json,
    'created_at', m.created_at,
    'regrades', coalesce((
      select jsonb_agg(jsonb_build_object(
        'season', r.regrade_season, 'score', r.score, 'letter', r.grade_letter,
        'breakdown', r.breakdown_json) order by r.regrade_season)
      from public.mock_regrades r where r.mock_id = m.id), '[]'))
  from public.mocks m
  where m.slug = p_slug;
$$;
