-- Phase 3: catalogue fields, price history, stock movements and import jobs.
-- Price history, stock movements and import jobs are append-only records:
-- the amounts cannot be changed after insert, and nothing can be deleted.

alter table public.products
  add column if not exists code            text,
  add column if not exists sku             text,
  add column if not exists barcode         text,
  add column if not exists category        text,
  add column if not exists brand           text,
  add column if not exists cost_paise      bigint check (cost_paise is null or cost_paise >= 0),
  add column if not exists track_stock     boolean not null default false,
  add column if not exists min_stock_milli bigint check (min_stock_milli is null or min_stock_milli >= 0),
  add column if not exists tax_rate_bp     integer check (tax_rate_bp is null or (tax_rate_bp between 0 and 10000)),
  add column if not exists auto_aliases    text[] not null default '{}';
create unique index if not exists products_shop_code on public.products (shop_id, code) where code is not null;

create table if not exists public.product_import_jobs (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  id          text not null,
  file_name   text not null,
  total_rows  integer not null check (total_rows >= 0),
  created     integer not null check (created >= 0),
  updated     integer not null check (updated >= 0),
  skipped     integer not null check (skipped >= 0),
  failed      integer not null check (failed >= 0),
  empty       integer not null check (empty >= 0),
  created_at  timestamptz not null,
  primary key (shop_id, id),
  check (created + updated + skipped + failed + empty = total_rows)
);

create table if not exists public.product_price_history (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  id          text not null,
  product_id  text not null,
  kind        text not null check (kind in ('selling','purchase')),
  old_paise   bigint check (old_paise is null or old_paise >= 0),
  new_paise   bigint check (new_paise is null or new_paise >= 0),
  source      text not null check (source in ('manual','import','bill')),
  created_at  timestamptz not null,
  primary key (shop_id, id),
  foreign key (shop_id, product_id) references public.products (shop_id, id)
);
create index if not exists price_history_product on public.product_price_history (shop_id, product_id, created_at);

create table if not exists public.inventory_movements (
  shop_id        uuid not null references public.shops (id) on delete cascade,
  id             text not null,
  product_id     text not null,
  kind           text not null check (kind in ('opening','sale','sale_reversal','adjustment')),
  qty_milli      bigint not null check (qty_milli <> 0 or kind = 'opening'),
  bill_id        text,
  import_job_id  text,
  note           text,
  created_at     timestamptz not null,
  primary key (shop_id, id),
  foreign key (shop_id, product_id) references public.products (shop_id, id)
);
create index if not exists movements_product on public.inventory_movements (shop_id, product_id, created_at);

-- ---------------------------------------------------------------- immutability
create or replace function public.forbid_record_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'product_price_history' then
    if (new.product_id, new.kind, new.old_paise, new.new_paise, new.source, new.created_at)
       is distinct from (old.product_id, old.kind, old.old_paise, old.new_paise, old.source, old.created_at) then
      raise exception 'price history cannot be changed';
    end if;
  elsif tg_table_name = 'inventory_movements' then
    if (new.product_id, new.kind, new.qty_milli, new.bill_id, new.created_at)
       is distinct from (old.product_id, old.kind, old.qty_milli, old.bill_id, old.created_at) then
      raise exception 'stock movements cannot be changed; record an adjustment instead';
    end if;
  elsif tg_table_name = 'product_import_jobs' then
    if (new.total_rows, new.created, new.updated, new.skipped, new.failed, new.empty)
       is distinct from (old.total_rows, old.created, old.updated, old.skipped, old.failed, old.empty) then
      raise exception 'import records cannot be changed';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists price_history_immutable on public.product_price_history;
create trigger price_history_immutable before update on public.product_price_history for each row execute function public.forbid_record_change();
drop trigger if exists movements_immutable on public.inventory_movements;
create trigger movements_immutable before update on public.inventory_movements for each row execute function public.forbid_record_change();
drop trigger if exists import_jobs_immutable on public.product_import_jobs;
create trigger import_jobs_immutable before update on public.product_import_jobs for each row execute function public.forbid_record_change();

-- ------------------------------------------------------------ row level security
do $$
declare t text;
begin
  foreach t in array array['product_import_jobs','product_price_history','inventory_movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(shop_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_member(shop_id))', t || '_insert', t);
    -- Upserts re-send unchanged rows; the trigger above rejects any real change.
    execute format('create policy %I on public.%I for update to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id))', t || '_update', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke delete, truncate on public.%I from authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;
