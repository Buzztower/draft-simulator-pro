-- Phase 2: compensatory picks, admin write access and the functions behind /admin
-- and scripts/pipeline.
--
-- Admin writes go through the signed-in admin's own session, so RLS checks is_admin
-- on every statement even if a route forgets to. No admin route needs the secret key.

create table public.compensatory_picks (
  id bigint generated always as identity primary key,
  season smallint not null,
  round smallint not null check (round between 3 and 7),
  -- Place among the extra picks at the end of the round.
  position_in_round smallint not null check (position_in_round between 1 and 40),
  original_team text not null references public.teams (code),
  -- Set when the pick has been traded.
  to_team text references public.teams (code),
  kind text not null default 'compensatory' check (kind in ('compensatory', 'resolution')),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deferrable so a later reorder can swap two rows in one statement.
  unique (season, round, position_in_round) deferrable initially immediate
);
create index compensatory_picks_original_team_idx on public.compensatory_picks (original_team);
create index compensatory_picks_to_team_idx on public.compensatory_picks (to_team);
create trigger set_updated_at before update on public.compensatory_picks
  for each row execute function private.set_updated_at();

-- One row per pick, holding who owns it now. A pick traded twice is edited, not added again.
drop index public.traded_picks_manual_lookup_idx;
alter table public.traded_picks_manual
  add constraint traded_picks_manual_pick_key unique (season, round, original_team);

-- Marks seed rows that stand in for real players until an admin replaces them.
alter table public.prospects add column is_placeholder boolean not null default false;

-- ---------------------------------------------------------------------------
-- Functions. All SECURITY INVOKER: they add atomicity, never privilege.
-- ---------------------------------------------------------------------------

-- Swaps in a whole computed order, so readers never see half of one.
create function public.replace_draft_order(p_season smallint, p_slots jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  inserted integer;
begin
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) < 224 then
    raise exception 'A draft order needs at least 224 picks' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('draft_order'), p_season);
  delete from public.draft_order_slots where season = p_season;
  insert into public.draft_order_slots
    (season, round, overall_pick, original_team, current_team, is_compensatory, is_projected,
     source_note)
  select p_season, s.round, s.overall_pick, s.original_team, s.current_team, s.is_compensatory,
    s.is_projected, s.source_note
  from jsonb_to_recordset(p_slots) as s(
    round smallint, overall_pick smallint, original_team text, current_team text,
    is_compensatory boolean, is_projected boolean, source_note text);
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

-- Closes gaps in the board and derives positional ranks. p_first wins ties on rank.
create function public.renumber_board(p_year smallint, p_first uuid[] default '{}') returns void
language sql security invoker set search_path = '' as $$
  with ranked as (
    select id, position,
      row_number() over (
        order by big_board_rank nulls last, (id = any (p_first)) desc, updated_at, id) as board
    from public.prospects where draft_year = p_year and is_active
  ), positional as (
    select id, board, row_number() over (partition by position order by board) as pos
    from ranked
  )
  update public.prospects p set big_board_rank = r.board, positional_rank = r.pos
  from positional r
  where p.id = r.id and (p.big_board_rank, p.positional_rank) is distinct from (r.board, r.pos);
$$;

create function public.move_prospect(p_id uuid, p_rank integer) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  target record;
begin
  select draft_year, big_board_rank into target
  from public.prospects where id = p_id and is_active;
  if not found then
    raise exception 'Prospect not found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('prospect_board'), target.draft_year);
  -- Read again under the lock: another move may have shifted this row.
  select draft_year, big_board_rank into target from public.prospects where id = p_id;
  update public.prospects set big_board_rank = case
      when id = p_id then p_rank
      when target.big_board_rank is null or p_rank < target.big_board_rank then big_board_rank + 1
      else big_board_rank - 1
    end
  where draft_year = target.draft_year and is_active and (
    id = p_id
    or (big_board_rank >= p_rank
        and (target.big_board_rank is null or big_board_rank < target.big_board_rank))
    or (big_board_rank <= p_rank and big_board_rank > target.big_board_rank));
  perform public.renumber_board(target.draft_year, array[p_id]);
end;
$$;

-- Adds or updates a batch of prospects, matched on name and school. Blank optional
-- fields keep what is already stored.
create function public.import_prospects(
  p_year smallint, p_rows jsonb, p_remove_placeholders boolean default false
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  touched uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('prospect_board'), p_year);
  if p_remove_placeholders then
    -- A placeholder already drafted in a room is hidden instead of deleted.
    update public.prospects p set is_active = false, big_board_rank = null, positional_rank = null
    where p.draft_year = p_year and p.is_placeholder
      and exists (select 1 from public.room_picks r where r.prospect_id = p.id);
    delete from public.prospects p
    where p.draft_year = p_year and p.is_placeholder
      and not exists (select 1 from public.room_picks r where r.prospect_id = p.id);
  end if;
  with upserted as (
    insert into public.prospects as p
      (draft_year, full_name, position, school, class_year, big_board_rank, height_in, weight_lb,
       forty_yd, scouting_blurb)
    select p_year, r.full_name, r.position, r.school, r.class_year, r.big_board_rank, r.height_in,
      r.weight_lb, r.forty_yd, r.scouting_blurb
    from jsonb_to_recordset(p_rows) as r(
      full_name text, position text, school text, class_year text, big_board_rank smallint,
      height_in numeric, weight_lb smallint, forty_yd numeric, scouting_blurb text)
    on conflict (draft_year, full_name, school) do update set
      position = excluded.position,
      class_year = coalesce(excluded.class_year, p.class_year),
      big_board_rank = excluded.big_board_rank,
      height_in = coalesce(excluded.height_in, p.height_in),
      weight_lb = coalesce(excluded.weight_lb, p.weight_lb),
      forty_yd = coalesce(excluded.forty_yd, p.forty_yd),
      scouting_blurb = coalesce(excluded.scouting_blurb, p.scouting_blurb),
      is_active = true,
      is_placeholder = false
    returning id
  )
  select array_agg(id) into touched from upserted;

  -- Imported players get exactly the rank in the file. Everyone else keeps their order
  -- and fills the numbers left over.
  with free as (
    select n, row_number() over (order by n) as place
    from generate_series(1, 2000) n
    where not exists (
      select 1 from public.prospects t where t.id = any (touched) and t.big_board_rank = n)
  ), others as (
    select id, row_number() over (order by big_board_rank nulls last, id) as place
    from public.prospects
    where draft_year = p_year and is_active and not (id = any (coalesce(touched, '{}')))
  )
  update public.prospects p set big_board_rank = free.n
  from others join free using (place)
  where p.id = others.id and p.big_board_rank is distinct from free.n;

  perform public.renumber_board(p_year, coalesce(touched, '{}'));
  return coalesce(cardinality(touched), 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------

alter table public.compensatory_picks enable row level security;

create policy "Admins read" on public.compensatory_picks
  for select to authenticated using ((select private.is_admin()));
create policy "Admins read inactive" on public.prospects
  for select to authenticated using ((select private.is_admin()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'traded_picks_manual', 'compensatory_picks', 'prospects', 'draft_order_slots'
  ] loop
    execute format('create policy "Admins insert" on public.%I
      for insert to authenticated with check ((select private.is_admin()))', t);
    execute format('create policy "Admins update" on public.%I for update to authenticated
      using ((select private.is_admin())) with check ((select private.is_admin()))', t);
    execute format('create policy "Admins delete" on public.%I
      for delete to authenticated using ((select private.is_admin()))', t);
  end loop;
end;
$$;
create policy "Admins update" on public.teams for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.compensatory_picks from anon, authenticated;
grant select, insert, update, delete on public.compensatory_picks to authenticated, service_role;
grant usage, select on all sequences in schema public to service_role;
grant insert, update, delete on
  public.traded_picks_manual, public.prospects, public.draft_order_slots to authenticated;
-- Column-level: a team's identity is seeded, never edited.
grant update (cap_space_m, needs_json) on public.teams to authenticated;

revoke all on function
  public.replace_draft_order(smallint, jsonb), public.renumber_board(smallint, uuid[]),
  public.move_prospect(uuid, integer), public.import_prospects(smallint, jsonb, boolean)
  from public, anon;
grant execute on function
  public.replace_draft_order(smallint, jsonb), public.renumber_board(smallint, uuid[]),
  public.move_prospect(uuid, integer), public.import_prospects(smallint, jsonb, boolean)
  to authenticated, service_role;
