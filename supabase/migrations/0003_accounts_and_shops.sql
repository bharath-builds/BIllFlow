-- Phase 2: accounts, shop profile, memberships and preferences.
-- Access to every shop table now goes through membership (is_member), not
-- shops.owner_id, so staff can be added later without new policies.

-- ------------------------------------------------------------------ profiles
create table if not exists public.profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Create the profile when the account is created; the name comes from sign-up metadata.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- --------------------------------------------------------------- shop profile
alter table public.shops
  add column if not exists category      text not null default 'general'
    check (category in ('grocery','supermarket','vegetables','clothing','stationery','tea_stall','general','other')),
  add column if not exists owner_name    text not null default '' check (char_length(owner_name) <= 80),
  add column if not exists currency      char(3) not null default 'INR' check (currency = 'INR'),
  add column if not exists address       text check (char_length(address) <= 200),
  add column if not exists contact_phone text check (contact_phone ~ '^[6-9][0-9]{9}$'),
  add column if not exists contact_email text check (char_length(contact_email) <= 120);
alter table public.shops add constraint shops_name_length check (char_length(trim(name)) between 2 and 60) not valid;

-- --------------------------------------------------------------- memberships
create table if not exists public.shop_memberships (
  shop_id    uuid not null references public.shops (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'owner' check (role in ('owner','staff')),
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index if not exists memberships_user on public.shop_memberships (user_id);

-- Existing shops: their owner becomes an owner member.
insert into public.shop_memberships (shop_id, user_id, role)
select id, owner_id, 'owner' from public.shops
on conflict do nothing;

-- New shops: the creator becomes the owner member, in the same transaction.
create or replace function public.add_owner_membership() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.shop_memberships (shop_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists shops_owner_membership on public.shops;
create trigger shops_owner_membership after insert on public.shops for each row execute function public.add_owner_membership();

create or replace function public.is_member(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_memberships m where m.shop_id = target and m.user_id = auth.uid());
$$;
revoke all on function public.is_member(uuid) from public;
grant execute on function public.is_member(uuid) to authenticated;

alter table public.shop_memberships enable row level security;
drop policy if exists memberships_read on public.shop_memberships;
create policy memberships_read on public.shop_memberships for select to authenticated
  using (user_id = auth.uid() or public.is_member(shop_id));
-- Memberships are written only by the trigger above (staff invites come later).

-- ------------------------------------------------------------ preferences
create table if not exists public.shop_preferences (
  shop_id      uuid primary key references public.shops (id) on delete cascade,
  lang         text not null default 'hi' check (lang in ('hi','te','ta','mr','bn','en')),
  speak        boolean not null default true,
  voice_uri    text,
  speech_rate  numeric(3,2) check (speech_rate between 0.5 and 1.5),
  updated_at   timestamptz not null default now()
);

-- --------------------------------------------------------------- policies
drop policy if exists shops_owner on public.shops;
drop policy if exists shops_select on public.shops;
drop policy if exists shops_insert on public.shops;
drop policy if exists shops_update on public.shops;
create policy shops_select on public.shops for select to authenticated using (owner_id = auth.uid() or public.is_member(id));
create policy shops_insert on public.shops for insert to authenticated with check (owner_id = auth.uid());
create policy shops_update on public.shops for update to authenticated using (public.is_member(id)) with check (public.is_member(id));
-- Ownership cannot be transferred by an update: only profile columns are writable.
revoke update on public.shops from authenticated;
grant update (name, lang, is_demo, category, owner_name, currency, address, contact_phone, contact_email, updated_at) on public.shops to authenticated;

do $$
declare t text;
begin
  foreach t in array array['products','customers','bills','bill_items','payments','ledger_entries','shop_preferences'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(shop_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_member(shop_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id))', t || '_update', t);
  end loop;
end $$;

drop function if exists public.owns_shop(uuid);

revoke all on public.profiles, public.shop_memberships, public.shop_preferences from anon;
grant select, insert, update on public.profiles, public.shop_preferences to authenticated;
grant select on public.shop_memberships to authenticated;
