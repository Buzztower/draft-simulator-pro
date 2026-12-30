-- Phase 6: draft night. Entering the real picks by hand, checking them against nflverse, and
-- what a finished room shows outside the room.
--
-- Room scores are not stored. They are worked out from real_draft_picks when someone looks, so
-- a corrected pick corrects every leaderboard at once.

-- The player on our board. A player who was not on it has a name and school only.
alter table public.real_draft_picks
  add column prospect_id uuid references public.prospects (id) on delete set null,
  -- Deferrable so one statement can swap the players of two picks.
  add constraint real_draft_picks_prospect_key unique (season, prospect_id)
    deferrable initially immediate;
create index real_draft_picks_prospect_idx on public.real_draft_picks (prospect_id);

create policy "Admins insert" on public.real_draft_picks
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admins update" on public.real_draft_picks for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins delete" on public.real_draft_picks
  for delete to authenticated using ((select private.is_admin()));
grant insert, update, delete on public.real_draft_picks to authenticated;

-- nflverse's list of picks, filled by scripts/pipeline/sync_draft_results.py. It is kept apart
-- so a sync never changes what was entered by hand: an admin compares the two and decides.
create table public.nflverse_draft_picks (
  season smallint not null,
  overall_pick smallint not null check (overall_pick > 0),
  round smallint not null check (round between 1 and 7),
  team_code text not null references public.teams (code),
  player_name text not null,
  position text not null,
  school text,
  gsis_id text,
  pfr_player_id text,
  synced_at timestamptz not null default now(),
  primary key (season, overall_pick)
);
create index nflverse_draft_picks_team_idx on public.nflverse_draft_picks (team_code);
alter table public.nflverse_draft_picks enable row level security;
create policy "Admins read" on public.nflverse_draft_picks
  for select to authenticated using ((select private.is_admin()));
revoke all on public.nflverse_draft_picks from anon, authenticated;
grant select on public.nflverse_draft_picks to authenticated;
grant select, insert, update, delete on public.nflverse_draft_picks to service_role;

-- ---------------------------------------------------------------------------
-- Tells open leaderboards to read again. As in rooms, the message carries no data.
-- ---------------------------------------------------------------------------

create function private.real_draft_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'real-draft', true);
  return null;
end;
$$;
revoke all on function private.real_draft_changed() from public;
create trigger real_draft_changed after insert or update or delete on public.real_draft_picks
  for each statement execute function private.real_draft_changed();

create policy "Anyone signed in hears the real draft" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'real-draft');

-- ---------------------------------------------------------------------------
-- The share card. Knowing the code is the permission, as with the invite page, where the same
-- person could join and see all of this. Only finished rooms, and no user ids.
-- ---------------------------------------------------------------------------

create function public.get_finished_room(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', r.name, 'rounds', r.rounds, 'chaos', r.settings_json ->> 'chaos',
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', m.display_name, 'teams', to_jsonb(m.claimed_teams)) order by m.joined_at, m.user_id)
      from public.room_members m where m.room_id = r.id), '[]'),
    'picks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'overall', p.overall_pick, 'prospectId', p.prospect_id, 'at', p.created_at)
        order by p.overall_pick)
      from public.room_picks p where p.room_id = r.id), '[]'),
    'trades', coalesce((
      select jsonb_agg(jsonb_build_object(
        'fromTeam', t.from_team, 'toTeam', t.to_team, 'offered', t.offered_json,
        'requested', t.requested_json, 'status', t.status, 'atPick', t.at_pick)
        order by t.settled_order)
      from public.room_trades t where t.room_id = r.id and t.status = 'accepted'), '[]'),
    'board', jsonb_build_object(
      'slots', b.slots_json, 'prospects', b.prospects_json, 'teams', b.teams_json))
  from public.rooms r join public.room_boards b on b.room_id = r.id
  where r.code = p_code and r.status = 'completed';
$$;
revoke all on function public.get_finished_room(text) from public;
grant execute on function public.get_finished_room(text) to anon, authenticated, service_role;
