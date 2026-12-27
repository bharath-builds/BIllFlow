-- Minimal Supabase Auth stubs for running BillFlow migrations and RLS tests
-- against a plain Postgres container (e.g. GitHub Actions CI).
-- Do NOT run this against a real Supabase project.

create role anon nologin;
create role authenticated nologin;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text unique,
  aud text,
  role text,
  raw_user_meta_data jsonb default '{}'::jsonb
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$$;
