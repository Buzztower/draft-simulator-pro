-- Minimal stand-ins for the parts of Supabase the migrations rely on.
-- For a disposable plain Postgres only. Never run against a Supabase project.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- Realtime: topic() names the channel being joined, send() keeps what was broadcast.
create schema realtime;
grant usage on schema realtime to authenticated, service_role;
create table realtime.messages (topic text, extension text, payload jsonb, event text, private boolean);
alter table realtime.messages enable row level security;
grant select, insert on realtime.messages to authenticated;
create function realtime.topic() returns text language sql stable as
  $$ select nullif(current_setting('realtime.topic', true), '') $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language sql security definer as
  $$ insert into realtime.messages values (topic, 'broadcast', payload, event, private) $$;
