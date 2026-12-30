-- GM report cards are public to read and closed to write. A shared mock carries its regrades.
\ir helpers.sql

insert into public.gm_tenures
  (team_code, gm_name, slug, start_season, control_type, authority, source_url)
  values ('DET', 'Test Person', 'test-person', 2024, 'primary', 'title', 'https://example.com');
insert into public.gm_report_cards (slug, report_json) values ('test-person', '{"name": "Test"}');
insert into public.mock_regrades (mock_id, regrade_season, score, grade_letter, breakdown_json)
  select id, y, 70 + y - 2027, 'C+', '{"year": 1}' from public.mocks, (values (2028), (2027)) v (y)
  where slug = 'guest-mock';

select pg_temp.expect_error(
  $$insert into public.gm_report_cards (slug, report_json) values ('Bad Slug', '{}')$$, '23514',
  'a report card needs a clean address');

set role anon;
select pg_temp.expect(count(*) = 1, 'anyone reads report cards') from public.gm_report_cards;
select pg_temp.expect(count(*) = 1, 'and tenures') from public.gm_tenures;
select pg_temp.expect_error($$update public.gm_report_cards set report_json = '{}'$$, '42501',
  'but cannot change a grade');
select pg_temp.expect_error('select * from public.mock_regrades', '42501',
  'or list regrades of every mock');
select pg_temp.expect(
  public.get_shared_mock('guest-mock') #>> '{regrades,0,season}' = '2027'
  and jsonb_array_length(public.get_shared_mock('guest-mock') -> 'regrades') = 2,
  'a shared mock brings its regrades, oldest first');
reset role;

set role authenticated;
select pg_temp.expect_error($$delete from public.gm_report_cards$$, '42501',
  'a signed-in user cannot remove one');
select pg_temp.expect_error(
  $$insert into public.mock_regrades (mock_id, regrade_season, score, grade_letter)
    select id, 2029, 100, 'A+' from public.mocks limit 1$$, '42501',
  'or regrade their own mock');
reset role;
