-- Phase 5: private draft rooms.
--
-- How two people can never make the same pick
--   * Every change to a draft goes through one of the functions below, and only the server
--     (service_role) can call them, after it has checked who is asking.
--   * Each function locks the room's row first, so changes to a room happen one at a time.
--   * rooms.version goes up with every change to the draft. The server reads the room, works
--     out the next step, and hands back the version it read. If the room moved on meanwhile
--     the function raises DR409 and writes nothing.
--   * The unique keys on room_picks (pick, prospect) stay as a second line of defence.
--
-- How everyone hears about it
--   * private.room_changed sends one small Realtime broadcast on the private topic
--     room:<id>. It carries no draft data. Browsers answer by calling get_room, so a missed
--     message can only delay a screen, never leave it wrong.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

alter table public.rooms
  add column version integer not null default 0,
  -- Seconds that were left when the clock was paused.
  add column clock_left_sec integer check (clock_left_sec >= 0);

-- A room drafts from the board as it was at the start. Slow drafts run for weeks, and the
-- live board, needs and order keep changing underneath them.
create table public.room_boards (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  -- Drives the CPU picks, so members cannot read it.
  seed bigint not null check (seed between 0 and 4294967295),
  slots_json jsonb not null check (jsonb_typeof(slots_json) = 'array'),
  prospects_json jsonb not null check (jsonb_typeof(prospects_json) = 'array'),
  teams_json jsonb not null check (jsonb_typeof(teams_json) = 'array'),
  created_at timestamptz not null default now()
);

-- The room's own copy of the board holds the player, so a prospect can leave the live board
-- while a draft is running.
alter table public.room_picks drop constraint room_picks_prospect_id_fkey;

-- Trades can include future picks, as in Team GM Mode, so each side is a list of assets.
alter table public.room_trades
  drop column offered_picks,
  drop column requested_picks,
  add column offered_json jsonb not null check (jsonb_typeof(offered_json) = 'array'),
  add column requested_json jsonb not null check (jsonb_typeof(requested_json) = 'array'),
  -- The pick on the clock when the trade was made.
  add column at_pick smallint check (at_pick > 0),
  -- Counts up within a room as trades are agreed. Null until then.
  add column settled_order integer check (settled_order > 0),
  drop constraint room_trades_status_check,
  add constraint room_trades_status_check
    check (status in ('pending', 'accepted', 'rejected', 'withdrawn', 'expired'));

-- Chat, and what happened in the room that is not a pick.
create table public.room_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('chat', 'event')),
  -- Copied in, so a message keeps its author after someone leaves.
  author text check (char_length(author) between 1 and 40),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  check ((kind = 'chat') = (author is not null))
);
create index room_messages_room_idx on public.room_messages (room_id, id desc);
create index room_messages_user_idx on public.room_messages (user_id);

alter table public.room_boards enable row level security;
alter table public.room_messages enable row level security;
create policy "Members read board" on public.room_boards
  for select to authenticated using (private.is_room_member(room_id));
create policy "Members read messages" on public.room_messages
  for select to authenticated using (private.is_room_member(room_id));

revoke all on public.room_boards, public.room_messages from anon, authenticated;
grant select (room_id, slots_json, prospects_json, teams_json, created_at)
  on public.room_boards to authenticated;
grant select on public.room_messages to authenticated;
grant select, insert, update, delete on public.room_boards, public.room_messages to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Realtime. Only members can listen to a room's topic or show themselves as online.
-- Nobody can send to it from a browser: broadcasts come from the database.
-- ---------------------------------------------------------------------------

create function private.can_join_topic(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_topic !~ '^room:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_room_member(substr(p_topic, 6)::uuid);
end;
$$;
revoke all on function private.can_join_topic(text) from public;
grant execute on function private.can_join_topic(text) to authenticated;

create policy "Room members listen" on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence')
    and (select private.can_join_topic((select realtime.topic()))));
create policy "Room members show presence" on realtime.messages for insert to authenticated
  with check (extension = 'presence'
    and (select private.can_join_topic((select realtime.topic()))));

create function private.room_changed(p_room uuid) returns void
language sql security definer set search_path = '' as $$
  select realtime.send(
    jsonb_build_object('version', r.version), 'changed', 'room:' || r.id, true)
  from public.rooms r where r.id = p_room;
$$;
revoke all on function private.room_changed(uuid) from public;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

create function private.room_snapshot(p_room uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'name', r.name, 'hostId', r.host_user_id,
    'draftYear', r.draft_year, 'rounds', r.rounds, 'mode', r.mode, 'timerSec', r.pick_timer_sec,
    'chaos', r.settings_json ->> 'chaos', 'status', r.status, 'version', r.version,
    'currentPick', r.current_pick_overall, 'deadlineAt', r.pick_deadline_at,
    'clockLeftSec', r.clock_left_sec, 'now', now(),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', m.user_id, 'name', m.display_name, 'teams', to_jsonb(m.claimed_teams))
        order by m.joined_at, m.user_id)
      from public.room_members m where m.room_id = r.id), '[]'),
    'picks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'overall', p.overall_pick, 'prospectId', p.prospect_id, 'userId', p.picked_by_user_id,
        'auto', p.is_auto_pick) order by p.overall_pick)
      from public.room_picks p where p.room_id = r.id), '[]'),
    'trades', coalesce((
      -- Accepted trades are replayed in the order they were agreed, not proposed.
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'fromTeam', t.from_team, 'toTeam', t.to_team, 'offered', t.offered_json,
        'requested', t.requested_json, 'status', t.status, 'atPick', t.at_pick)
        order by t.settled_order nulls last, t.id)
      from public.room_trades t
      where t.room_id = r.id and t.status in ('pending', 'accepted')), '[]'),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'kind', x.kind, 'userId', x.user_id, 'author', x.author, 'body', x.body,
        'at', x.created_at) order by x.id)
      from (select * from public.room_messages where room_id = r.id order by id desc limit 100) x
    ), '[]'))
  from public.rooms r where r.id = p_room;
$$;
revoke all on function private.room_snapshot(uuid) from public;

-- For members: everything that changes during a draft. Null for anyone else.
create function public.get_room(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.room_snapshot(r.id) from public.rooms r
  where r.code = p_code and private.is_room_member(r.id);
$$;

-- For the invite page. Knowing the code is the permission, as with a shared mock.
create function public.get_room_invite(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', r.name, 'rounds', r.rounds, 'mode', r.mode, 'timerSec', r.pick_timer_sec,
    'status', r.status,
    'host', (select m.display_name from public.room_members m
             where m.room_id = r.id and m.user_id = r.host_user_id),
    'members', (select count(*) from public.room_members m where m.room_id = r.id))
  from public.rooms r where r.code = p_code;
$$;

-- For the server: the snapshot, plus the board and the seed once the draft has started.
create function public.load_room(p_code text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.room_snapshot(r.id) || jsonb_build_object('board', (
    select jsonb_build_object('seed', b.seed, 'slots', b.slots_json,
      'prospects', b.prospects_json, 'teams', b.teams_json)
    from public.room_boards b where b.room_id = r.id))
  from public.rooms r where r.code = p_code;
$$;

-- ---------------------------------------------------------------------------
-- Writing. Every function is for the server only.
-- DR404, DR409 and DR422 carry a message that is safe to show.
-- ---------------------------------------------------------------------------

-- Locks the room until the end of the transaction. Pass the version the caller read, or null
-- when the change does not depend on where the draft is.
create function private.lock_room(p_room uuid, p_version integer) returns public.rooms
language plpgsql set search_path = '' as $$
declare
  room public.rooms;
begin
  select * into room from public.rooms where id = p_room for update;
  if not found then
    raise exception 'That room is gone' using errcode = 'DR404';
  end if;
  if room.version <> p_version then
    raise exception 'The draft has moved on' using errcode = 'DR409';
  end if;
  return room;
end;
$$;

create function private.log_event(p_room uuid, p_body text) returns void
language sql set search_path = '' as $$
  insert into public.room_messages (room_id, kind, body)
  select p_room, 'event', p_body where p_body is not null;
$$;

create function private.deadline(p_seconds integer) returns timestamptz
language sql stable set search_path = '' as $$
  select clock_timestamp() + make_interval(secs => p_seconds);
$$;

create function public.create_room(
  p_code text, p_user uuid, p_display_name text, p_name text, p_year smallint, p_rounds smallint,
  p_mode text, p_timer_sec integer, p_chaos text
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  -- One at a time per person, so the limit below cannot be raced.
  perform pg_advisory_xact_lock(hashtext('create_room'), hashtext(p_user::text));
  if (select count(*) from public.rooms
      where host_user_id = p_user and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have opened 20 rooms today. Try again tomorrow.' using errcode = 'DR422';
  end if;
  insert into public.rooms
    (code, host_user_id, name, draft_year, rounds, mode, pick_timer_sec, settings_json)
  values (p_code, p_user, p_name, p_year, p_rounds, p_mode, p_timer_sec,
    jsonb_build_object('chaos', p_chaos))
  returning id into new_id;
  insert into public.room_members (room_id, user_id, display_name)
  values (new_id, p_user, p_display_name);
end;
$$;

create function public.join_room(p_room uuid, p_user uuid, p_display_name text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.lock_room(p_room, null);
  if exists (select 1 from public.room_members where room_id = p_room and user_id = p_user) then
    return;
  end if;
  if (select count(*) from public.room_members where room_id = p_room) >= 40 then
    raise exception 'This room is full' using errcode = 'DR422';
  end if;
  if exists (select 1 from public.room_members
      where room_id = p_room and lower(display_name) = lower(p_display_name)) then
    raise exception 'Someone in this room already uses that name' using errcode = 'DR422';
  end if;
  insert into public.room_members (room_id, user_id, display_name)
  values (p_room, p_user, p_display_name);
  perform private.log_event(p_room, p_display_name || ' joined');
  perform private.room_changed(p_room);
end;
$$;

create function public.claim_team(p_room uuid, p_user uuid, p_team text, p_claim boolean)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, null);
begin
  if room.status <> 'lobby' then
    raise exception 'The draft has started, so teams are set' using errcode = 'DR422';
  end if;
  if p_claim and exists (select 1 from public.room_members
      where room_id = p_room and user_id <> p_user and p_team = any (claimed_teams)) then
    raise exception 'Someone just took %', p_team using errcode = 'DR409';
  end if;
  update public.room_members
  set claimed_teams = array_remove(claimed_teams, p_team)
    || case when p_claim then array[p_team] else '{}'::text[] end
  where room_id = p_room and user_id = p_user;
  -- Start checks the version, so it can never miss a team claimed a moment before.
  update public.rooms set version = version + 1 where id = p_room;
  perform private.room_changed(p_room);
end;
$$;

-- The CPU takes over the teams of someone who leaves or is removed.
create function public.remove_member(p_room uuid, p_user uuid, p_note text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, null);
  teams text[];
begin
  if room.host_user_id = p_user then
    raise exception 'The host cannot leave the room' using errcode = 'DR422';
  end if;
  delete from public.room_members where room_id = p_room and user_id = p_user
  returning claimed_teams into teams;
  if not found then return; end if;
  update public.room_trades set status = 'expired'
  where room_id = p_room and status = 'pending'
    and (from_team = any (teams) or to_team = any (teams));
  update public.rooms set version = version + 1 where id = p_room;
  perform private.log_event(p_room, p_note);
  perform private.room_changed(p_room);
end;
$$;

create function public.start_room(
  p_room uuid, p_version integer, p_seed bigint, p_slots jsonb, p_prospects jsonb, p_teams jsonb,
  p_clock_sec integer
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, p_version);
begin
  if room.status <> 'lobby' then
    raise exception 'This draft has already started' using errcode = 'DR409';
  end if;
  if not exists (select 1 from public.room_members
      where room_id = p_room and cardinality(claimed_teams) > 0) then
    raise exception 'Someone has to claim a team first' using errcode = 'DR422';
  end if;
  insert into public.room_boards (room_id, seed, slots_json, prospects_json, teams_json)
  values (p_room, p_seed, p_slots, p_prospects, p_teams);
  update public.rooms set status = 'active', version = version + 1,
    pick_deadline_at = private.deadline(p_clock_sec)
  where id = p_room;
  perform private.log_event(p_room, 'The draft started');
  perform private.room_changed(p_room);
end;
$$;

-- Writes one pick, or a run of picks when CPU teams follow. p_only_expired is for auto-picks:
-- they count only if the clock really has run out, judged by the database's own time.
create function public.commit_picks(
  p_room uuid, p_version integer, p_picks jsonb, p_clock_sec integer, p_done boolean,
  p_only_expired boolean, p_note text
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, p_version);
  made integer := jsonb_array_length(p_picks);
begin
  if room.status <> 'active' then
    raise exception 'The clock is not running' using errcode = 'DR409';
  end if;
  if p_only_expired and room.pick_deadline_at > clock_timestamp() then
    raise exception 'There is still time on the clock' using errcode = 'DR409';
  end if;
  if made = 0 or exists (
    select 1 from jsonb_array_elements(p_picks) with ordinality as e(pick, n)
    where (e.pick ->> 'overall')::integer <> room.current_pick_overall + n - 1
  ) then
    raise exception 'Those picks are not next' using errcode = 'DR409';
  end if;
  insert into public.room_picks
    (room_id, overall_pick, round, team_code, prospect_id, picked_by_user_id, is_auto_pick)
  select p_room, x.overall, x.round, x.team, x.prospect_id, x.user_id, x.auto
  from jsonb_to_recordset(p_picks) as x(
    overall smallint, round smallint, team text, prospect_id uuid, user_id uuid, auto boolean);
  update public.rooms set
    version = version + 1,
    current_pick_overall = room.current_pick_overall + made,
    status = case when p_done then 'completed' else 'active' end,
    pick_deadline_at = case when p_done then null else private.deadline(p_clock_sec) end
  where id = p_room;
  -- An offer dies with any pick in it.
  update public.room_trades t set status = 'expired'
  where t.room_id = p_room and t.status = 'pending' and (p_done or exists (
    select 1 from jsonb_array_elements(t.offered_json || t.requested_json) a
    where a ->> 'kind' = 'current'
      and (a ->> 'overall')::integer < room.current_pick_overall + made));
  perform private.log_event(p_room, p_note);
  if p_done then perform private.log_event(p_room, 'The draft is over'); end if;
  perform private.room_changed(p_room);
end;
$$;

-- Takes back every pick from p_overall on and restarts that pick's clock. Trades stand.
create function public.undo_picks(
  p_room uuid, p_version integer, p_overall smallint, p_clock_sec integer, p_note text
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, p_version);
begin
  if room.status not in ('active', 'paused') then
    raise exception 'There is no draft running' using errcode = 'DR409';
  end if;
  delete from public.room_picks where room_id = p_room and overall_pick >= p_overall;
  update public.rooms set version = version + 1, current_pick_overall = p_overall,
    pick_deadline_at = case when status = 'active' then private.deadline(p_clock_sec) end,
    clock_left_sec = case when status = 'paused' then p_clock_sec end
  where id = p_room;
  perform private.log_event(p_room, p_note);
  perform private.room_changed(p_room);
end;
$$;

create function public.pause_room(p_room uuid, p_paused boolean, p_note text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, null);
begin
  if room.status <> (case when p_paused then 'active' else 'paused' end) then
    raise exception 'The clock has already changed' using errcode = 'DR409';
  end if;
  update public.rooms set version = version + 1,
    status = case when p_paused then 'paused' else 'active' end,
    clock_left_sec = case when p_paused then
      greatest(0, ceil(extract(epoch from room.pick_deadline_at - clock_timestamp())))::integer end,
    pick_deadline_at = case when not p_paused then private.deadline(room.clock_left_sec) end
  where id = p_room;
  perform private.log_event(p_room, p_note);
  perform private.room_changed(p_room);
end;
$$;

create function public.propose_trade(
  p_room uuid, p_version integer, p_from text, p_to text, p_offered jsonb, p_requested jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, p_version);
begin
  if room.status not in ('active', 'paused') then
    raise exception 'There is no draft running' using errcode = 'DR409';
  end if;
  if (select count(*) from public.room_trades
      where room_id = p_room and from_team = p_from and status = 'pending') >= 5 then
    raise exception 'You already have five offers waiting. Take one back first.'
      using errcode = 'DR422';
  end if;
  insert into public.room_trades (room_id, from_team, to_team, offered_json, requested_json)
  values (p_room, p_from, p_to, p_offered, p_requested);
  perform private.room_changed(p_room);
end;
$$;

-- Makes a trade: a waiting offer when p_trade is set, otherwise a new one a CPU team agreed to.
-- p_clock_sec restarts the clock when the pick on it changed hands. Null leaves it running.
create function public.settle_trade(
  p_room uuid, p_version integer, p_trade bigint, p_from text, p_to text, p_offered jsonb,
  p_requested jsonb, p_clock_sec integer, p_note text
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms := private.lock_room(p_room, p_version);
  next_order integer := (select coalesce(max(settled_order), 0) + 1
    from public.room_trades where room_id = p_room);
begin
  if room.status not in ('active', 'paused') then
    raise exception 'There is no draft running' using errcode = 'DR409';
  end if;
  if p_trade is null then
    insert into public.room_trades (room_id, from_team, to_team, offered_json, requested_json,
      status, at_pick, settled_order)
    values (p_room, p_from, p_to, p_offered, p_requested, 'accepted', room.current_pick_overall,
      next_order);
  else
    update public.room_trades
    set status = 'accepted', at_pick = room.current_pick_overall, settled_order = next_order
    where id = p_trade and room_id = p_room and status = 'pending';
    if not found then
      raise exception 'That offer is no longer open' using errcode = 'DR409';
    end if;
  end if;
  -- Any other offer that includes a pick that just moved is void.
  update public.room_trades t set status = 'expired'
  where t.room_id = p_room and t.status = 'pending' and exists (
    select 1 from jsonb_array_elements(t.offered_json || t.requested_json) a
    join jsonb_array_elements(p_offered || p_requested) b on a = b);
  update public.rooms set version = version + 1,
    pick_deadline_at = case when status = 'active' and p_clock_sec is not null
      then private.deadline(p_clock_sec) else pick_deadline_at end,
    clock_left_sec = case when status = 'paused' and p_clock_sec is not null
      then p_clock_sec else clock_left_sec end
  where id = p_room;
  perform private.log_event(p_room, p_note);
  perform private.room_changed(p_room);
end;
$$;

create function public.close_trade(p_room uuid, p_trade bigint, p_status text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.lock_room(p_room, null);
  update public.room_trades set status = p_status
  where id = p_trade and room_id = p_room and status = 'pending'
    and p_status in ('rejected', 'withdrawn');
  if not found then
    raise exception 'That offer is no longer open' using errcode = 'DR409';
  end if;
  perform private.room_changed(p_room);
end;
$$;

create function public.post_room_message(p_room uuid, p_user uuid, p_body text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform private.lock_room(p_room, null);
  if (select count(*) from public.room_messages
      where room_id = p_room and user_id = p_user and created_at > now() - interval '10 seconds'
     ) >= 8 then
    raise exception 'Slow down a little' using errcode = 'DR422';
  end if;
  insert into public.room_messages (room_id, user_id, kind, author, body)
  select p_room, p_user, 'chat', m.display_name, p_body
  from public.room_members m where m.room_id = p_room and m.user_id = p_user;
  perform private.room_changed(p_room);
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------

revoke all on function private.lock_room(uuid, integer), private.log_event(uuid, text),
  private.deadline(integer) from public;
grant usage on schema private to service_role;
grant execute on function private.room_snapshot(uuid), private.room_changed(uuid),
  private.lock_room(uuid, integer), private.log_event(uuid, text), private.deadline(integer)
  to service_role;

revoke all on function public.get_room(text), public.get_room_invite(text) from public, anon;
grant execute on function public.get_room(text) to authenticated;
grant execute on function public.get_room_invite(text) to anon, authenticated;

do $$
declare
  f regprocedure;
begin
  for f in select oid::regprocedure from pg_proc
    where pronamespace = 'public'::regnamespace and proname = any (array[
      'load_room', 'create_room', 'join_room', 'claim_team', 'remove_member', 'start_room',
      'commit_picks', 'undo_picks', 'pause_room', 'propose_trade', 'settle_trade', 'close_trade',
      'post_room_message'])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
