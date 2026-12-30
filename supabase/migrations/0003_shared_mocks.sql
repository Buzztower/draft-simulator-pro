-- Phase 3: opening a shared mock.
--
-- Knowing the slug is the permission. This function returns one mock for one exact slug, so
-- the page needs no secret key and mocks still cannot be listed. It leaves out who made it.
create function public.get_shared_mock(p_slug text) returns jsonb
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
    'created_at', m.created_at)
  from public.mocks m
  where m.slug = p_slug;
$$;

revoke all on function public.get_shared_mock(text) from public;
grant execute on function public.get_shared_mock(text) to anon, authenticated, service_role;
