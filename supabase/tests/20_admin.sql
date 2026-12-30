-- Admin write access and the board and draft order functions. Runs after 10_rls.sql,
-- which leaves alice as a normal user, bob as an admin, and one traded pick.
\ir helpers.sql

\set alice '00000000-0000-0000-0000-00000000000a'
\set bob '00000000-0000-0000-0000-00000000000b'

create function pg_temp.slots(count integer) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
    'round', least((n - 1) / 32 + 1, 7), 'overall_pick', n, 'original_team', 'DET',
    'current_team', 'KC', 'is_compensatory', false, 'is_projected', true, 'source_note', null))
  from generate_series(1, count) n;
$$;
create function pg_temp.board() returns text language sql as $$
  select string_agg(full_name || ' ' || positional_rank, ', ' order by big_board_rank)
  from public.prospects where draft_year = 2028 and is_active;
$$;

set role anon;
select pg_temp.expect_error('select * from public.compensatory_picks', '42501',
  'anon cannot read compensatory picks');
select pg_temp.expect_error('select public.replace_draft_order(2027::smallint, ''[]'')', '42501',
  'anon cannot call replace_draft_order');
select pg_temp.expect_error('select public.import_prospects(2027::smallint, ''[]'')', '42501',
  'anon cannot call import_prospects');
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', :'alice', false) \g /dev/null
select pg_temp.expect_error(
  $$insert into public.traded_picks_manual (season, round, original_team, to_team)
    values (2027, 2, 'DET', 'KC')$$, '42501', 'non-admin cannot add a trade');
select pg_temp.expect_error(
  $$insert into public.compensatory_picks (season, round, position_in_round, original_team)
    values (2027, 3, 1, 'DET')$$, '42501', 'non-admin cannot add a compensatory pick');
select pg_temp.expect_error('select public.replace_draft_order(2027::smallint, pg_temp.slots(224))',
  '42501', 'non-admin cannot replace the draft order');
select pg_temp.expect_error(
  $$select public.import_prospects(2028::smallint,
    '[{"full_name":"X","position":"QB","school":"Y","big_board_rank":1}]')$$,
  '42501', 'non-admin cannot import prospects');
update public.teams set cap_space_m = 99;
delete from public.prospects;
reset role;
select pg_temp.expect(count(*) = 0, 'non-admin cannot change cap space')
  from public.teams where cap_space_m = 99;
select pg_temp.expect(count(*) = 2, 'non-admin cannot delete prospects') from public.prospects;

set role authenticated;
select set_config('request.jwt.claim.sub', :'bob', false) \g /dev/null
select pg_temp.expect(count(*) = 2, 'admin sees hidden prospects') from public.prospects;
update public.teams set cap_space_m = 12.5, needs_json = '{"QB": 5}' where code = 'DET';
select pg_temp.expect(cap_space_m = 12.5, 'admin edits cap and needs')
  from public.teams where code = 'DET';
select pg_temp.expect_error($$update public.teams set name = 'X'$$, '42501',
  'admin cannot rename a team');
select pg_temp.expect_error(
  $$insert into public.traded_picks_manual (season, round, original_team, to_team)
    values (2027, 1, 'DET', 'KC')$$, '23505', 'a pick can only be listed as traded once');
insert into public.compensatory_picks (season, round, position_in_round, original_team)
  values (2027, 3, 1, 'DET');

select pg_temp.expect(public.replace_draft_order(2027::smallint, pg_temp.slots(225)) = 225,
  'admin replaces the draft order');
select pg_temp.expect(public.replace_draft_order(2027::smallint, pg_temp.slots(224)) = 224,
  'a second run replaces the first');
select pg_temp.expect(count(*) = 224, 'no picks are left over') from public.draft_order_slots;
select pg_temp.expect_error('select public.replace_draft_order(2027::smallint, ''[]'')', '22023',
  'an empty order is refused');
select pg_temp.expect(count(*) = 224, 'and the old order survives') from public.draft_order_slots;

insert into public.prospects (draft_year, full_name, position, school, big_board_rank, is_placeholder)
  values (2028, 'Filler', 'QB', 'TBD', 1, true);
select pg_temp.expect(public.import_prospects(2028::smallint, '[
  {"full_name":"A","position":"QB","school":"S","big_board_rank":1,"scouting_blurb":"Good"},
  {"full_name":"B","position":"QB","school":"S","big_board_rank":2},
  {"full_name":"C","position":"WR","school":"S","big_board_rank":7},
  {"full_name":"D","position":"QB","school":"S","big_board_rank":9}]') = 4, 'import adds rows');
select pg_temp.expect(pg_temp.board() = 'A 1, B 2, Filler 3, C 1, D 4',
  'imported ranks are exact, others fill in after, gaps close');
select pg_temp.expect(public.import_prospects(2028::smallint,
  '[{"full_name":"A","position":"QB","school":"S","big_board_rank":1}]', true) = 1,
  'importing again updates');
select pg_temp.expect(pg_temp.board() = 'A 1, B 2, C 1, D 3', 'placeholders are removed');
select pg_temp.expect(scouting_blurb = 'Good', 'a blank column keeps the stored blurb')
  from public.prospects where full_name = 'A' and draft_year = 2028;

select public.move_prospect(id, 1) from public.prospects where full_name = 'D' \g /dev/null
select pg_temp.expect(pg_temp.board() = 'D 1, A 2, B 3, C 1', 'a prospect moves up');
select public.move_prospect(id, 3) from public.prospects where full_name = 'D' \g /dev/null
select pg_temp.expect(pg_temp.board() = 'A 1, B 2, D 3, C 1', 'a prospect moves down');
select public.move_prospect(id, 900) from public.prospects where full_name = 'A' \g /dev/null
select pg_temp.expect(pg_temp.board() = 'B 1, D 2, C 1, A 3', 'a rank past the end means last');
select pg_temp.expect_error(
  $$select public.move_prospect('00000000-0000-0000-0000-000000000000', 1)$$, 'P0002',
  'moving an unknown prospect fails');
reset role;
