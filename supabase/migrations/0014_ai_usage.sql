-- Daily count of hosted AI calls, so no account (and no crowd of accounts) can run
-- up the bill. Only counts are kept: never what was said. Clients cannot read or
-- write the table; take_ai_call() adds one for the caller and returns today's counts.

create table if not exists public.ai_usage (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null,
  calls    integer not null default 0 check (calls >= 0),
  primary key (user_id, day)
);
create index if not exists ai_usage_day on public.ai_usage (day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.take_ai_call() returns table (mine integer, everyone integer)
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.uid() is null then
    raise exception 'sign in first';
  end if;
  insert into public.ai_usage as u (user_id, day, calls) values (auth.uid(), today, 1)
    on conflict (user_id, day) do update set calls = u.calls + 1
    returning u.calls into mine;
  select coalesce(sum(a.calls), 0)::integer into everyone from public.ai_usage a where a.day = today;
  return next;
end $$;
revoke all on function public.take_ai_call() from public, anon;
grant execute on function public.take_ai_call() to authenticated;
