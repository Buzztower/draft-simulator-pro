-- Opening a shared mock by slug.
\ir helpers.sql

set role anon;
select pg_temp.expect(
  public.get_shared_mock('guest-mock') ->> 'rounds' = '3', 'anon opens a mock by its slug');
select pg_temp.expect(
  not public.get_shared_mock('guest-mock') ? 'user_id', 'a shared mock does not say who made it');
select pg_temp.expect(public.get_shared_mock('guest-moc') is null, 'a wrong slug finds nothing');
select pg_temp.expect(public.get_shared_mock('%') is null, 'a slug is not a pattern');
select pg_temp.expect_error('select * from public.mocks', '42501', 'anon still cannot list mocks');
select pg_temp.expect_error(
  $$insert into public.mocks (slug, draft_year, user_teams, rounds, grade_letter)
    values ('forged-mock', 2027, '{DET}', 3, 'A+')$$, '42501', 'anon cannot write a mock');
reset role;

set role authenticated;
select pg_temp.expect_error(
  $$insert into public.mocks (slug, draft_year, user_teams, rounds, grade_letter)
    values ('forged-mock', 2027, '{DET}', 3, 'A+')$$, '42501', 'a user cannot write a mock directly');
reset role;
