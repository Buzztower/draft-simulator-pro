-- Draft rooms: who can see them, and the guards against two people making the same pick.
\ir helpers.sql

\set alice '00000000-0000-0000-0000-00000000000a'
\set bob '00000000-0000-0000-0000-00000000000b'
\set carol '00000000-0000-0000-0000-00000000000c'
insert into auth.users (id) values (:'carol');

-- The server's side.
set role service_role;
select public.create_room('ROOM22', :'alice', 'Alice', 'Friday draft', 2027::smallint,
  1::smallint, 'live', 60, 'balanced') \g /dev/null
select id as room from public.rooms where code = 'ROOM22' \gset
select set_config('test.room', :'room', false) \g /dev/null
select public.join_room(:'room', :'bob', 'Bob') \g /dev/null
select public.join_room(:'room', :'bob', 'Bob') \g /dev/null
select pg_temp.expect(count(*) = 2, 'joining twice adds one member')
  from public.room_members where room_id = :'room';
select pg_temp.expect_error(
  format('select public.join_room(%L, %L, %L)', :'room', :'carol', 'bob'),
  'DR422', 'a name can be used once in a room');
select pg_temp.expect_error(
  format('select public.start_room(%L, 0, 1, %L, %L, %L, 60)', :'room', '[]', '[]', '[]'),
  'DR422', 'a draft needs someone with a team');

select public.claim_team(:'room', :'alice', 'DET', true) \g /dev/null
select pg_temp.expect_error(
  format('select public.claim_team(%L, %L, %L, true)', :'room', :'bob', 'DET'),
  'DR409', 'a team belongs to one person');
select public.claim_team(:'room', :'bob', 'KC', true) \g /dev/null
select pg_temp.expect_error(
  format('select public.start_room(%L, 1, 1, %L, %L, %L, 60)', :'room', '[]', '[]', '[]'),
  'DR409', 'starting with an old view of the lobby is refused');
select public.start_room(:'room', 2, 7, '[{"round":1,"team":"DET"}]', '[]', '[]', 60) \g /dev/null
select pg_temp.expect(status = 'active' and pick_deadline_at > now() + interval '50 seconds',
  'the clock starts') from public.rooms where id = :'room';
select pg_temp.expect_error(
  format('select public.claim_team(%L, %L, %L, true)', :'room', :'bob', 'DET'),
  'DR422', 'teams are set once the draft starts');

create function pg_temp.pick(p_version int, p_overall int, p_player int, p_expired boolean = false)
returns text language sql as $$
  select format('select public.commit_picks(%L, %s, %L, 60, false, %L, null)',
    current_setting('test.room'), p_version, jsonb_build_array(jsonb_build_object(
      'overall', p_overall, 'round', 1, 'team', 'DET', 'auto', false,
      'prospect_id', format('30000000-0000-0000-0000-%s', lpad(p_player::text, 12, '0')))),
    p_expired);
$$;
select pg_temp.expect_error(pg_temp.pick(3, 1, 1, true), 'DR409', 'no auto-pick with time left');
select pg_temp.expect_error(pg_temp.pick(3, 2, 1), 'DR409', 'nobody can pick out of turn');
select pg_temp.pick(3, 1, 1) as first_pick \gset
:first_pick \g /dev/null
select pg_temp.expect_error(pg_temp.pick(3, 1, 2), 'DR409', 'the second try at a pick is refused');
select pg_temp.expect_error(pg_temp.pick(4, 2, 1), '23505', 'a player cannot go twice');
select pg_temp.expect(current_pick_overall = 2 and version = 4, 'a refused pick changes nothing')
  from public.rooms where id = :'room';

select public.pause_room(:'room', true, 'Paused') \g /dev/null
select pg_temp.expect(pick_deadline_at is null and clock_left_sec between 55 and 60,
  'pausing keeps the time left') from public.rooms where id = :'room';
select pg_temp.expect_error(pg_temp.pick(5, 2, 2), 'DR409', 'no picks while paused');
select public.pause_room(:'room', false, 'Resumed') \g /dev/null
select pg_temp.expect(pick_deadline_at > now() and clock_left_sec is null, 'and resuming uses it')
  from public.rooms where id = :'room';

select public.propose_trade(:'room', 6, 'KC', 'DET', '[{"kind":"current","overall":4}]',
  '[{"kind":"current","overall":2}]') \g /dev/null
select public.propose_trade(:'room', 6, 'KC', 'DET', '[{"kind":"current","overall":5}]',
  '[{"kind":"current","overall":2}]') \g /dev/null
select max(id) as offer from public.room_trades where room_id = :'room' \gset
select public.settle_trade(:'room', 6, :offer, 'KC', 'DET', '[{"kind":"current","overall":5}]',
  '[{"kind":"current","overall":2}]', null, 'Trade') \g /dev/null
select pg_temp.expect(array_agg(status order by id) = '{expired,accepted}',
  'agreeing one trade voids others for the same pick') from public.room_trades
  where room_id = :'room';
select pg_temp.expect_error(
  format('select public.settle_trade(%L, 7, %s, %L, %L, %L, %L, null, null)', :'room', :offer,
    'KC', 'DET', '[]', '[]'), 'DR409', 'an offer can be accepted once');

select public.propose_trade(:'room', 7, 'KC', 'DET', '[{"kind":"current","overall":4}]',
  '[{"kind":"current","overall":3}]') \g /dev/null
select pg_temp.pick(7, 2, 2) as second_pick \gset
:second_pick \g /dev/null
select pg_temp.expect(count(*) = 1, 'an offer outlives other picks') from public.room_trades
  where room_id = :'room' and status = 'pending';
select pg_temp.pick(8, 3, 3) as third_pick \gset
:third_pick \g /dev/null
select pg_temp.expect(count(*) = 0, 'and dies with its own') from public.room_trades
  where room_id = :'room' and status = 'pending';

select public.undo_picks(:'room', 9, 2::smallint, 60, 'Undone') \g /dev/null
select pg_temp.expect(current_pick_overall = 2
  and (select count(*) from public.room_picks where room_id = :'room') = 1, 'undo goes back')
  from public.rooms where id = :'room';
update public.rooms set pick_deadline_at = now() - interval '1 second' where id = :'room';
select pg_temp.pick(10, 2, 9, true) as late_pick \gset
:late_pick \g /dev/null
select pg_temp.expect(current_pick_overall = 3, 'an expired clock can be auto-picked')
  from public.rooms where id = :'room';

select public.post_room_message(:'room', :'bob', 'nice pick') \g /dev/null
select pg_temp.expect(author = 'Bob', 'chat keeps the name') from public.room_messages
  where room_id = :'room' and kind = 'chat';
select pg_temp.expect(public.load_room('ROOM22') -> 'board' ->> 'seed' = '7', 'the server gets the seed');
reset role;

-- Members.
set role authenticated;
select set_config('request.jwt.claim.sub', :'bob', false) \g /dev/null
select set_config('realtime.topic', 'room:' || :'room', false) \g /dev/null
select pg_temp.expect(jsonb_array_length(public.get_room('ROOM22') -> 'picks') = 2,
  'a member opens the room');
select pg_temp.expect(not public.get_room('ROOM22')::text like '%seed%', 'without the CPU seed');
select pg_temp.expect_error('select seed from public.room_boards', '42501', 'and cannot select it');
select pg_temp.expect(count(*) > 0, 'a member hears the room') from realtime.messages;
insert into realtime.messages (topic, extension) values ('room:' || :'room', 'presence');
select pg_temp.expect_error($$insert into realtime.messages (topic, extension)
  values (realtime.topic(), 'broadcast')$$, '42501', 'but cannot broadcast to it');
select pg_temp.expect_error(
  $$insert into public.room_picks (room_id, overall_pick, round, team_code, prospect_id)
    values (gen_random_uuid(), 1, 1, 'KC', gen_random_uuid())$$, '42501',
  'a member cannot write a pick directly');
select pg_temp.expect_error($$update public.room_members set claimed_teams = '{KC}'$$, '42501',
  'or claim a team directly');
select pg_temp.expect_error($$select public.load_room('ROOM22')$$, '42501',
  'or call a server function');
select pg_temp.expect_error(format('select public.pause_room(%L, true, null)', :'room'), '42501',
  'or pause the room');

-- Everyone else.
select set_config('request.jwt.claim.sub', :'carol', false) \g /dev/null
select pg_temp.expect(public.get_room('ROOM22') is null, 'an outsider cannot open the room');
select pg_temp.expect(count(*) = 0, 'or read its chat') from public.room_messages;
select pg_temp.expect(count(*) = 0, 'or its board') from (select room_id from public.room_boards) b;
select pg_temp.expect(count(*) = 0, 'or hear it') from realtime.messages;
select pg_temp.expect_error($$insert into realtime.messages (topic, extension)
  values (realtime.topic(), 'presence')$$, '42501', 'or appear in it');
select pg_temp.expect(public.get_room_invite('ROOM22') ->> 'host' = 'Alice',
  'but an invite link shows whose room it is');
reset role;
set role anon;
select pg_temp.expect(public.get_room_invite('ROOM22') ->> 'name' = 'Friday draft',
  'signed in or not');
select pg_temp.expect_error($$select public.get_room('ROOM22')$$, '42501', 'anon cannot open a room');
reset role;

set role service_role;
select public.remove_member(:'room', :'bob', 'Bob left') \g /dev/null
select pg_temp.expect_error(format('select public.remove_member(%L, %L, null)', :'room', :'alice'),
  'DR422', 'the host stays');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :'bob', false) \g /dev/null
select pg_temp.expect(public.get_room('ROOM22') is null, 'someone who left loses access');
reset role;
