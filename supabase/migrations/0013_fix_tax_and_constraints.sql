-- Phase 1 production hardening:
--   1. Fix bills total check so bills with tax_paise > 0 can be saved/synced.
--   2. Add non-negative / range checks for tax columns on bills and bill_items.
--   3. Lock bill_items.tax_rate_bp and bill_items.tax_paise in the immutability trigger.
--   4. Prevent clients from flipping shops.is_demo to hide a real shop.
--   5. Validate shops_name_length if existing rows satisfy it.
--   6. Add unique (shop_id, number) index on bills to catch duplicate invoice numbers.
-- Additive/hardening migration. Safe to run via `npm run db:migrate`.

-- 1. Replace the unnamed v1 check (total_paise = subtotal_paise - discount_paise)
--    with a tax-aware check.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.bills'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%total_paise = (subtotal_paise - discount_paise)%'
  loop
    execute format('alter table public.bills drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.bills drop constraint if exists bills_total_check;
alter table public.bills add constraint bills_total_check
  check (total_paise = subtotal_paise - discount_paise + coalesce(tax_paise, 0));

-- 2. Tax value bounds.
alter table public.bills drop constraint if exists bills_tax_paise_check;
alter table public.bills add constraint bills_tax_paise_check
  check (tax_paise is null or tax_paise >= 0);

alter table public.bill_items drop constraint if exists bill_items_tax_paise_check;
alter table public.bill_items add constraint bill_items_tax_paise_check
  check (tax_paise is null or tax_paise >= 0);

alter table public.bill_items drop constraint if exists bill_items_tax_rate_bp_check;
alter table public.bill_items add constraint bill_items_tax_rate_bp_check
  check (tax_rate_bp is null or (tax_rate_bp between 0 and 10000));

-- 3. Lock tax columns on bill_items in the immutability trigger.
create or replace function public.forbid_amount_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'bills' then
    if (new.total_paise, new.subtotal_paise, new.discount_paise, new.tax_paise, new.method, new.customer_id, new.cash_paise, new.upi_paise, new.credit_paise)
       is distinct from (old.total_paise, old.subtotal_paise, old.discount_paise, old.tax_paise, old.method, old.customer_id, old.cash_paise, old.upi_paise, old.credit_paise) then
      raise exception 'bill amounts cannot be changed; record a reversal instead';
    end if;
  elsif tg_table_name = 'bill_items' then
    if (new.qty_milli, new.rate_paise, new.total_paise, new.tax_rate_bp, new.tax_paise)
       is distinct from (old.qty_milli, old.rate_paise, old.total_paise, old.tax_rate_bp, old.tax_paise) then
      raise exception 'bill item amounts cannot be changed';
    end if;
  elsif tg_table_name = 'payments' then
    if (new.amount_paise, new.customer_id) is distinct from (old.amount_paise, old.customer_id) then
      raise exception 'payment amounts cannot be changed; record a reversal instead';
    end if;
  elsif tg_table_name = 'ledger_entries' then
    if (new.amount_paise, new.customer_id, new.kind) is distinct from (old.amount_paise, old.customer_id, old.kind) then
      raise exception 'ledger entries cannot be changed; record a reversal instead';
    end if;
  end if;
  return new;
end $$;

-- 4. Clients cannot flip is_demo on their shop (0003 granted update on it).
revoke update (is_demo) on public.shops from authenticated;

-- 5. Validate previously unvalidated shop name length constraint when clean.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.shops'::regclass and conname = 'shops_name_length' and not convalidated
  ) then
    alter table public.shops validate constraint shops_name_length;
  end if;
end $$;

-- 6. Prevent duplicate bill numbers within the same shop.
create unique index if not exists bills_shop_number on public.bills (shop_id, number);
