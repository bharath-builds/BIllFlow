-- BillFlow cloud backup schema (v1).
-- Mirrors the prototype's local data model so a shop's books can be backed up
-- and restored. Each table is scoped to a shop, and each shop belongs to one
-- Supabase Auth user. Row Level Security limits every row to that owner.
-- Financial amounts cannot be changed after insert, and there are no delete
-- policies: corrections stay as reversal records, as in the app.

create table if not exists public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  name        text not null,
  lang        text not null default 'hi',
  is_demo     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.products (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  id          text not null,
  name        text not null,
  names       jsonb not null default '{}',
  aliases     text[] not null default '{}',
  unit        text not null check (unit in ('kg','g','l','ml','packet','piece','dozen')),
  rate_paise  bigint check (rate_paise is null or rate_paise >= 0),
  updated_at  timestamptz not null,
  primary key (shop_id, id)
);

create table if not exists public.customers (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  id          text not null,
  name        text not null,
  phone       text,
  created_at  timestamptz not null,
  primary key (shop_id, id)
);

create table if not exists public.bills (
  shop_id         uuid not null references public.shops (id) on delete cascade,
  id              text not null,
  number          integer not null,
  subtotal_paise  bigint not null check (subtotal_paise >= 0),
  discount_paise  bigint not null default 0 check (discount_paise >= 0),
  total_paise     bigint not null check (total_paise > 0),
  method          text not null check (method in ('cash','credit')),
  customer_id     text,
  created_at      timestamptz not null,
  voided_at       timestamptz,
  primary key (shop_id, id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id),
  check (total_paise = subtotal_paise - discount_paise),
  check (method = 'cash' or customer_id is not null)
);
create index if not exists bills_shop_created on public.bills (shop_id, created_at);

create table if not exists public.bill_items (
  shop_id      uuid not null,
  bill_id      text not null,
  line_no      integer not null,
  item_id      text not null,
  product_id   text,
  name         text not null,
  qty_milli    bigint not null check (qty_milli > 0),
  unit         text not null,
  rate_paise   bigint not null check (rate_paise >= 0),
  total_paise  bigint not null check (total_paise >= 0),
  uncertain    boolean not null default false,
  primary key (shop_id, bill_id, line_no),
  foreign key (shop_id, bill_id) references public.bills (shop_id, id) on delete cascade
);

create table if not exists public.payments (
  shop_id      uuid not null references public.shops (id) on delete cascade,
  id           text not null,
  customer_id  text not null,
  amount_paise bigint not null check (amount_paise > 0),
  created_at   timestamptz not null,
  voided_at    timestamptz,
  primary key (shop_id, id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id)
);

create table if not exists public.ledger_entries (
  shop_id      uuid not null references public.shops (id) on delete cascade,
  id           text not null,
  customer_id  text not null,
  kind         text not null check (kind in ('opening','credit','payment','reversal')),
  amount_paise bigint not null check (amount_paise <> 0),
  bill_id      text,
  payment_id   text,
  reverses_id  text,
  note         text,
  created_at   timestamptz not null,
  primary key (shop_id, id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id)
);
create index if not exists ledger_shop_customer on public.ledger_entries (shop_id, customer_id, created_at);

-- ---------------------------------------------------------------- immutability
create or replace function public.forbid_amount_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'bills' and (new.total_paise, new.subtotal_paise, new.discount_paise, new.method, new.customer_id)
       is distinct from (old.total_paise, old.subtotal_paise, old.discount_paise, old.method, old.customer_id) then
    raise exception 'bill amounts cannot be changed; record a reversal instead';
  elsif tg_table_name = 'bill_items' and (new.qty_milli, new.rate_paise, new.total_paise)
       is distinct from (old.qty_milli, old.rate_paise, old.total_paise) then
    raise exception 'bill item amounts cannot be changed';
  elsif tg_table_name = 'payments' and (new.amount_paise, new.customer_id) is distinct from (old.amount_paise, old.customer_id) then
    raise exception 'payment amounts cannot be changed; record a reversal instead';
  elsif tg_table_name = 'ledger_entries' and (new.amount_paise, new.customer_id, new.kind)
       is distinct from (old.amount_paise, old.customer_id, old.kind) then
    raise exception 'ledger entries cannot be changed; record a reversal instead';
  end if;
  return new;
end $$;

drop trigger if exists bills_immutable on public.bills;
create trigger bills_immutable before update on public.bills for each row execute function public.forbid_amount_change();
drop trigger if exists bill_items_immutable on public.bill_items;
create trigger bill_items_immutable before update on public.bill_items for each row execute function public.forbid_amount_change();
drop trigger if exists payments_immutable on public.payments;
create trigger payments_immutable before update on public.payments for each row execute function public.forbid_amount_change();
drop trigger if exists ledger_immutable on public.ledger_entries;
create trigger ledger_immutable before update on public.ledger_entries for each row execute function public.forbid_amount_change();

-- ------------------------------------------------------------ row level security
create or replace function public.owns_shop(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shops s where s.id = target and s.owner_id = auth.uid());
$$;
revoke all on function public.owns_shop(uuid) from public;
grant execute on function public.owns_shop(uuid) to authenticated;

alter table public.shops enable row level security;
drop policy if exists shops_owner on public.shops;
create policy shops_owner on public.shops for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['products','customers','bills','bill_items','payments','ledger_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.owns_shop(shop_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.owns_shop(shop_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.owns_shop(shop_id)) with check (public.owns_shop(shop_id))', t || '_update', t);
  end loop;
end $$;

-- Anonymous visitors get nothing; signed-in users get only what RLS allows.
revoke all on public.shops, public.products, public.customers, public.bills, public.bill_items, public.payments, public.ledger_entries from anon;
grant select, insert, update on public.shops, public.products, public.customers, public.bills, public.bill_items, public.payments, public.ledger_entries to authenticated;
