-- DraftSimulatorPro initial schema.
--
-- Access model
--   * Row Level Security is on for every table.
--   * Grants are explicit. Supabase no longer exposes new public tables to the
--     Data API automatically, and Postgres checks grants before RLS.
--   * Reference data is world-readable. Only service_role writes it.
--   * Grades, picks and room state are written by the server after it verifies the
--     caller, so clients cannot forge them. Clients get read access only.
--   * Shared mocks are looked up by slug on the server. There is deliberately no
--     public read policy on mocks, because it would let anyone list all of them.

create schema if not exists private;
revoke all on schema private from public;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------------

-- Codes are current franchises. The pipeline maps relocated teams (OAK, SD, STL)
-- to their current code before writing any table that references teams.
create table public.teams (
  code text primary key check (code ~ '^[A-Z]{2,3}$'),
  city text not null,
  name text not null,
  conference text not null check (conference in ('AFC', 'NFC')),
  division text not null check (division in ('East', 'North', 'South', 'West')),
  accent_hex text not null check (accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  cap_space_m numeric(7, 2),
  needs_json jsonb not null default '{}'::jsonb check (jsonb_typeof(needs_json) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.seasons_games (
  game_id text primary key,
  season smallint not null,
  week smallint not null check (week between 1 and 23),
  game_type text not null check (game_type in ('REG', 'WC', 'DIV', 'CON', 'SB')),
  home_team text not null references public.teams (code),
  away_team text not null references public.teams (code),
  home_score smallint check (home_score >= 0),
  away_score smallint check (away_score >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_team <> away_team),
  check ((home_score is null) = (away_score is null))
);
create index seasons_games_season_week_idx on public.seasons_games (season, week);
create index seasons_games_home_team_idx on public.seasons_games (home_team);
create index seasons_games_away_team_idx on public.seasons_games (away_team);

create table public.draft_order_slots (
  id bigint generated always as identity primary key,
  season smallint not null,
  round smallint not null check (round between 1 and 7),
  overall_pick smallint not null check (overall_pick > 0),
  original_team text not null references public.teams (code),
  current_team text not null references public.teams (code),
  is_compensatory boolean not null default false,
  is_projected boolean not null default true,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season, overall_pick)
);
create index draft_order_slots_original_team_idx on public.draft_order_slots (original_team);
create index draft_order_slots_current_team_idx on public.draft_order_slots (current_team, season);

create table public.traded_picks_manual (
  id bigint generated always as identity primary key,
  season smallint not null,
  round smallint not null check (round between 1 and 7),
  original_team text not null references public.teams (code),
  to_team text not null references public.teams (code),
  conditions_note text,
  announced_date date,
  verified_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index traded_picks_manual_lookup_idx
  on public.traded_picks_manual (season, round, original_team);
create index traded_picks_manual_original_team_idx on public.traded_picks_manual (original_team);
create index traded_picks_manual_to_team_idx on public.traded_picks_manual (to_team);
create index traded_picks_manual_verified_by_idx on public.traded_picks_manual (verified_by);

create table public.prospects (
  id uuid primary key default gen_random_uuid(),
  draft_year smallint not null,
  full_name text not null,
  position text not null,
  school text not null,
  class_year text,
  big_board_rank smallint check (big_board_rank > 0),
  positional_rank smallint check (positional_rank > 0),
  height_in numeric(4, 2) check (height_in > 0),
  weight_lb smallint check (weight_lb > 0),
  forty_yd numeric(4, 2) check (forty_yd > 0),
  combine_json jsonb not null default '{}'::jsonb check (jsonb_typeof(combine_json) = 'object'),
  college_stats_json jsonb not null default '{}'::jsonb
    check (jsonb_typeof(college_stats_json) = 'object'),
  scouting_blurb text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (draft_year, full_name, school)
);
create index prospects_board_idx on public.prospects (draft_year, big_board_rank) where is_active;
create index prospects_position_idx on public.prospects (draft_year, position, positional_rank);

create table public.trade_value_curve (
  overall_pick smallint primary key check (overall_pick between 1 and 262),
  value_points numeric(7, 2) not null check (value_points > 0),
  expected_wav numeric(6, 2) not null,
  curve_version text not null,
  computed_at timestamptz not null default now()
);

create table public.real_draft_picks (
  id bigint generated always as identity primary key,
  season smallint not null check (season >= 2007),
  round smallint not null check (round between 1 and 7),
  overall_pick smallint not null check (overall_pick > 0),
  team_code text not null references public.teams (code),
  player_name text not null,
  position text not null,
  school text,
  nflverse_gsis_id text,
  pfr_player_id text,
  w_av numeric(6, 2),
  games smallint check (games >= 0),
  seasons_played smallint check (seasons_played >= 0),
  pro_bowls smallint not null default 0 check (pro_bowls >= 0),
  all_pros smallint not null default 0 check (all_pros >= 0),
  snap_pct_avg numeric(5, 4) check (snap_pct_avg between 0 and 1),
  epa_total numeric(8, 2),
  source text not null check (source in ('manual', 'nflverse')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season, overall_pick)
);
create index real_draft_picks_team_idx on public.real_draft_picks (team_code, season);
create index real_draft_picks_gsis_idx on public.real_draft_picks (nflverse_gsis_id);

create table public.gm_tenures (
  id bigint generated always as identity primary key,
  team_code text not null references public.teams (code),
  gm_name text not null,
  start_season smallint not null,
  end_season smallint,
  control_type text not null check (control_type in ('primary', 'shared', 'coach_gm')),
  source_url text not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_season is null or end_season >= start_season),
  unique (team_code, gm_name, start_season)
);

create table public.gm_grades_cache (
  id bigint generated always as identity primary key,
  gm_tenure_id bigint not null references public.gm_tenures (id) on delete cascade,
  season smallint, -- null means the career rollup
  picks_count smallint not null check (picks_count >= 0),
  expected_value_sum numeric(9, 2) not null,
  actual_value_sum numeric(9, 2) not null,
  value_added_per_pick numeric(8, 3) not null,
  hit_rate numeric(5, 4) check (hit_rate between 0 and 1),
  grade_letter text not null check (grade_letter ~ '^([A-D][+-]?|F)$'),
  is_provisional boolean not null default false,
  computed_at timestamptz not null default now(),
  unique nulls not distinct (gm_tenure_id, season)
);

-- ---------------------------------------------------------------------------
-- Users and mocks
-- ---------------------------------------------------------------------------

create table public.user_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 40),
  favorite_team text references public.teams (code) on delete set null,
  plan text not null default 'free' check (plan in ('free', 'pro', 'season_pass')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_profiles_favorite_team_idx on public.user_profiles (favorite_team);

create table public.mocks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{8,32}$'),
  user_id uuid references auth.users (id) on delete cascade, -- null for guests without a session
  draft_year smallint not null,
  user_teams text[] not null check (cardinality(user_teams) between 1 and 32),
  rounds smallint not null check (rounds between 1 and 7),
  settings_json jsonb not null default '{}'::jsonb check (jsonb_typeof(settings_json) = 'object'),
  picks_json jsonb not null default '[]'::jsonb check (jsonb_typeof(picks_json) = 'array'),
  trades_json jsonb not null default '[]'::jsonb check (jsonb_typeof(trades_json) = 'array'),
  grade_letter text check (grade_letter ~ '^([A-D][+-]?|F)$'),
  grade_score numeric(5, 2) check (grade_score between 0 and 100),
  grade_breakdown_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mocks_user_idx on public.mocks (user_id, created_at desc);
create index mocks_draft_year_idx on public.mocks (draft_year);

create table public.mock_regrades (
  id bigint generated always as identity primary key,
  mock_id uuid not null references public.mocks (id) on delete cascade,
  regrade_season smallint not null,
  score numeric(5, 2) not null check (score between 0 and 100),
  grade_letter text not null check (grade_letter ~ '^([A-D][+-]?|F)$'),
  breakdown_json jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  unique (mock_id, regrade_season)
);

-- ---------------------------------------------------------------------------
-- Private draft rooms
-- ---------------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host_user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  draft_year smallint not null,
  rounds smallint not null check (rounds between 1 and 7),
  mode text not null check (mode in ('live', 'slow')),
  pick_timer_sec integer not null check (pick_timer_sec > 0),
  status text not null default 'lobby'
    check (status in ('lobby', 'active', 'paused', 'completed')),
  current_pick_overall smallint not null default 1 check (current_pick_overall > 0),
  pick_deadline_at timestamptz,
  settings_json jsonb not null default '{}'::jsonb check (jsonb_typeof(settings_json) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rooms_host_idx on public.rooms (host_user_id);
-- Serves the every-minute auto-pick sweep.
create index rooms_deadline_idx on public.rooms (pick_deadline_at) where status = 'active';

-- One team per member is enforced by the Phase 5 claim RPC: an array column
-- cannot carry a cross-row uniqueness constraint.
create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  claimed_teams text[] not null default '{}',
  is_ready boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index room_members_user_idx on public.room_members (user_id);

create table public.room_picks (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  overall_pick smallint not null check (overall_pick > 0),
  round smallint not null check (round between 1 and 7),
  team_code text not null references public.teams (code),
  prospect_id uuid not null references public.prospects (id),
  picked_by_user_id uuid references auth.users (id) on delete set null, -- null for CPU or auto
  is_auto_pick boolean not null default false,
  created_at timestamptz not null default now(),
  unique (room_id, overall_pick),
  unique (room_id, prospect_id)
);
create index room_picks_prospect_idx on public.room_picks (prospect_id);
create index room_picks_team_idx on public.room_picks (team_code);
create index room_picks_user_idx on public.room_picks (picked_by_user_id);

create table public.room_trades (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  from_team text not null references public.teams (code),
  to_team text not null references public.teams (code),
  offered_picks integer[] not null,
  requested_picks integer[] not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_team <> to_team),
  check (cardinality(offered_picks) + cardinality(requested_picks) > 0)
);
create index room_trades_room_idx on public.room_trades (room_id, status);
create index room_trades_from_team_idx on public.room_trades (from_team);
create index room_trades_to_team_idx on public.room_trades (to_team);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'teams', 'seasons_games', 'draft_order_slots', 'traded_picks_manual', 'prospects',
    'real_draft_picks', 'gm_tenures', 'user_profiles', 'mocks', 'rooms', 'room_trades'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function private.set_updated_at()', t);
  end loop;
end;
$$;

-- Every account, anonymous guests included, gets a profile row.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS helpers. SECURITY DEFINER avoids recursive policy checks. They live in a
-- schema the Data API does not expose.
-- ---------------------------------------------------------------------------

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select is_admin from public.user_profiles where id = (select auth.uid())), false);
$$;

create function private.is_room_member(target_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members
    where room_id = target_room and user_id = (select auth.uid())
  );
$$;

revoke all on function private.is_admin(), private.is_room_member(uuid) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_admin(), private.is_room_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;
alter table public.seasons_games enable row level security;
alter table public.draft_order_slots enable row level security;
alter table public.traded_picks_manual enable row level security;
alter table public.prospects enable row level security;
alter table public.trade_value_curve enable row level security;
alter table public.user_profiles enable row level security;
alter table public.mocks enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_picks enable row level security;
alter table public.room_trades enable row level security;
alter table public.real_draft_picks enable row level security;
alter table public.gm_tenures enable row level security;
alter table public.gm_grades_cache enable row level security;
alter table public.mock_regrades enable row level security;

create policy "Public read" on public.teams for select to anon, authenticated using (true);
create policy "Public read" on public.seasons_games for select to anon, authenticated using (true);
create policy "Public read" on public.draft_order_slots
  for select to anon, authenticated using (true);
create policy "Public read active" on public.prospects
  for select to anon, authenticated using (is_active);
create policy "Public read" on public.trade_value_curve
  for select to anon, authenticated using (true);
create policy "Public read" on public.real_draft_picks
  for select to anon, authenticated using (true);
create policy "Public read" on public.gm_tenures for select to anon, authenticated using (true);
create policy "Public read" on public.gm_grades_cache
  for select to anon, authenticated using (true);

create policy "Admins read" on public.traded_picks_manual
  for select to authenticated using ((select private.is_admin()));

create policy "Read own profile" on public.user_profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Update own profile" on public.user_profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Read own mocks" on public.mocks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Delete own mocks" on public.mocks
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "Read regrades of own mocks" on public.mock_regrades
  for select to authenticated using (
    exists (select 1 from public.mocks m where m.id = mock_id and m.user_id = (select auth.uid()))
  );

create policy "Members read room" on public.rooms
  for select to authenticated using (private.is_room_member(id));
create policy "Members read members" on public.room_members
  for select to authenticated using (private.is_room_member(room_id));
create policy "Members read picks" on public.room_picks
  for select to authenticated using (private.is_room_member(room_id));
create policy "Members read trades" on public.room_trades
  for select to authenticated using (private.is_room_member(room_id));

-- ---------------------------------------------------------------------------
-- Grants. Start from nothing so the result is the same on every project.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on
  public.teams, public.seasons_games, public.draft_order_slots, public.prospects,
  public.trade_value_curve, public.real_draft_picks, public.gm_tenures, public.gm_grades_cache
  to anon, authenticated;

grant select on
  public.traded_picks_manual, public.user_profiles, public.mocks, public.mock_regrades,
  public.rooms, public.room_members, public.room_picks, public.room_trades
  to authenticated;

grant delete on public.mocks to authenticated;
-- Column-level: users can never change their own plan or is_admin.
grant update (display_name, favorite_team) on public.user_profiles to authenticated;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
