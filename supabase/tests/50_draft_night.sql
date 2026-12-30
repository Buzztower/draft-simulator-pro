-- Real draft picks: who can enter them, who hears about it, and what a finished room shows.
-- Runs after 40_rooms.sql, which leaves ROOM22 unfinished with alice as host. Bob is an admin.
\ir helpers.sql

\set alice '00000000-0000-0000-0000-00000000000a'
\set bob '00000000-0000-0000-0000-00000000000b'

insert into public.prospects (draft_year, full_name, position, school)
  values (2029, 'Night One', 'QB', 'Test U'), (2029, 'Night Two', 'WR', 'Test U');
select id as one from public.prospects where full_name = 'Night One' \gset
select id as two from public.prospects where full_name = 'Night Two' \gset
insert into public.nflverse_draft_picks
  (season, overall_pick, round, team_code, player_name, position)
  values (2029, 1, 1, 'DET', 'Night One', 'QB');

create function pg_temp.enter(overall integer, player uuid) returns text language sql as $$
  select format('insert into public.real_draft_picks
    (season, round, overall_pick, team_code, player_name, position, source, prospect_id)
    values (2029, 1, %s, ''DET'', ''Test'', ''QB'', ''manual'', %L)', overall, player);
$$;

set role anon;
select pg_temp.expect_error(pg_temp.enter(1, null), '42501', 'anon cannot enter a real pick');
select pg_temp.expect_error('select * from public.nflverse_draft_picks', '42501',
  'or read the nflverse copy');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false) \g /dev/null
select pg_temp.expect_error(pg_temp.enter(1, null), '42501', 'nor can a normal user');
select pg_temp.expect(count(*) = 0, 'who sees no nflverse copy') from public.nflverse_draft_picks;

select set_config('request.jwt.claim.sub', :'bob', false) \g /dev/null
delete from public.real_draft_picks where season = 2029;
select pg_temp.enter(1, :'one') as entry \gset
:entry;
select pg_temp.enter(2, :'two') as entry \gset
:entry;
select pg_temp.expect(count(*) = 2, 'an admin enters picks')
  from public.real_draft_picks where season = 2029;
select pg_temp.expect_error(pg_temp.enter(3, :'one'), '23505', 'a player is drafted once');
update public.real_draft_picks
  set prospect_id = case overall_pick when 1 then :'two'::uuid else :'one'::uuid end
  where season = 2029;
select pg_temp.expect(prospect_id = :'two', 'two picks can swap players')
  from public.real_draft_picks where season = 2029 and overall_pick = 1;
select pg_temp.expect(count(*) = 1, 'an admin reads the nflverse copy')
  from public.nflverse_draft_picks;
select pg_temp.expect_error('delete from public.nflverse_draft_picks', '42501',
  'but cannot change it');

select set_config('request.jwt.claim.sub', :'alice', false) \g /dev/null
select set_config('realtime.topic', 'real-draft', false) \g /dev/null
select pg_temp.expect(count(*) > 0, 'everyone signed in hears a new pick') from realtime.messages
  where topic = 'real-draft';
select pg_temp.expect_error($$insert into realtime.messages (topic, extension)
  values ('real-draft', 'broadcast')$$, '42501', 'but cannot announce one');
delete from public.real_draft_picks;
reset role;
select pg_temp.expect(count(*) = 2, 'and cannot remove one')
  from public.real_draft_picks where season = 2029;
set role anon;
select pg_temp.expect(count(*) = 2, 'anyone can read the real picks')
  from public.real_draft_picks where season = 2029;
select pg_temp.expect(public.get_finished_room('ROOM22') is null,
  'a room still drafting shows nothing outside it');
reset role;
update public.rooms set status = 'completed' where code = 'ROOM22';
set role anon;
select pg_temp.expect(public.get_finished_room('ROOM22') -> 'members' -> 0 ->> 'name' = 'Alice',
  'a finished one shows its names to whoever has the code');
select pg_temp.expect(public.get_finished_room('ROOM22')::text !~ '(seed|0000000000a)',
  'without the seed or user ids');
reset role;
