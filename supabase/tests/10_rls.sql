-- Behavioural checks for grants and RLS. Any failure raises and aborts.
create function pg_temp.expect(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end;
$$;

-- Runs a statement that must be refused with the given SQLSTATE.
create function pg_temp.expect_error(statement text, code text, label text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = code then
      raise notice 'ok: %', label;
      return;
    end if;
    raise exception 'FAILED: % (got % %)', label, sqlstate, sqlerrm;
  end;
  raise exception 'FAILED: % (statement succeeded)', label;
end;
$$;

select pg_temp.expect(count(*) = 16 and bool_and(relrowsecurity), 'RLS is on for all 16 tables')
from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';
select pg_temp.expect(
  not exists (
    select 1 from pg_class c where relnamespace = 'public'::regnamespace and relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid)),
  'every table has a policy');

\set alice '00000000-0000-0000-0000-00000000000a'
\set bob '00000000-0000-0000-0000-00000000000b'
insert into auth.users values (:'alice'), (:'bob');
select pg_temp.expect(count(*) = 2, 'profiles are created with accounts') from public.user_profiles;

set role service_role;
insert into public.teams (code, city, name, conference, division, accent_hex) values
  ('DET', 'Detroit', 'Lions', 'NFC', 'North', '#336699'),
  ('KC', 'Kansas City', 'Chiefs', 'AFC', 'West', '#993333');
insert into public.prospects (id, draft_year, full_name, position, school, is_active) values
  ('10000000-0000-0000-0000-000000000001', 2027, 'Test One', 'QB', 'State', true),
  ('10000000-0000-0000-0000-000000000002', 2027, 'Test Two', 'OT', 'Tech', false);
insert into public.traded_picks_manual (season, round, original_team, to_team)
  values (2027, 1, 'DET', 'KC');
insert into public.mocks (slug, user_id, draft_year, user_teams, rounds) values
  ('alice-mock', :'alice', 2027, '{DET}', 3), ('guest-mock', null, 2027, '{KC}', 3);
insert into public.rooms (id, code, host_user_id, name, draft_year, rounds, mode, pick_timer_sec)
  values ('20000000-0000-0000-0000-000000000001', 'ABC123', :'alice', 'Test', 2027, 1, 'live', 60);
insert into public.room_members (room_id, user_id, display_name)
  values ('20000000-0000-0000-0000-000000000001', :'alice', 'Alice');
insert into public.room_picks (room_id, overall_pick, round, team_code, prospect_id) values
  ('20000000-0000-0000-0000-000000000001', 1, 1, 'DET', '10000000-0000-0000-0000-000000000001');
select pg_temp.expect_error(
  $$insert into public.room_picks (room_id, overall_pick, round, team_code, prospect_id) values
    ('20000000-0000-0000-0000-000000000001', 2, 1, 'KC', '10000000-0000-0000-0000-000000000001')$$,
  '23505', 'a prospect cannot be drafted twice in a room');
select pg_temp.expect_error(
  $$insert into public.room_picks (room_id, overall_pick, round, team_code, prospect_id) values
    ('20000000-0000-0000-0000-000000000001', 1, 1, 'KC', '10000000-0000-0000-0000-000000000002')$$,
  '23505', 'a pick cannot be made twice in a room');
reset role;

set role anon;
select pg_temp.expect(count(*) = 2, 'anon reads teams') from public.teams;
select pg_temp.expect(count(*) = 1, 'anon sees active prospects only') from public.prospects;
select pg_temp.expect_error('select * from public.mocks', '42501', 'anon cannot read mocks');
select pg_temp.expect_error('select * from public.rooms', '42501', 'anon cannot read rooms');
select pg_temp.expect_error('delete from public.teams', '42501', 'anon cannot write teams');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false) \g /dev/null
select pg_temp.expect(count(*) = 1, 'owner sees only their own mock') from public.mocks;
select pg_temp.expect(count(*) = 1, 'member sees the room') from public.rooms;
select pg_temp.expect(count(*) = 1, 'member sees picks') from public.room_picks;
select pg_temp.expect(count(*) = 1, 'user sees only their own profile') from public.user_profiles;
select pg_temp.expect(count(*) = 0, 'non-admin cannot see raw traded picks')
  from public.traded_picks_manual;
update public.user_profiles set display_name = 'Alice';
select pg_temp.expect(display_name = 'Alice', 'user updates their display name')
  from public.user_profiles;
select pg_temp.expect_error(
  'update public.user_profiles set is_admin = true', '42501', 'user cannot become admin');
select pg_temp.expect_error(
  $$update public.user_profiles set plan = 'pro'$$, '42501', 'user cannot change plan');
select pg_temp.expect_error(
  $$update public.mocks set grade_letter = 'A+'$$, '42501', 'user cannot forge a grade');

select set_config('request.jwt.claim.sub', :'bob', false) \g /dev/null
select pg_temp.expect(count(*) = 0, 'other users cannot see the mock') from public.mocks;
select pg_temp.expect(count(*) = 0, 'non-member cannot see the room') from public.rooms;
select pg_temp.expect(count(*) = 0, 'non-member cannot see members') from public.room_members;
select pg_temp.expect(count(*) = 0, 'non-member cannot see picks') from public.room_picks;
delete from public.mocks;
reset role;
select pg_temp.expect(count(*) = 2, 'users cannot delete mocks they do not own') from public.mocks;

update public.user_profiles set is_admin = true where id = :'bob';
set role authenticated;
select pg_temp.expect(count(*) = 1, 'admin sees raw traded picks') from public.traded_picks_manual;
reset role;
