-- Phase 3: Diaspora currency/region/phone parity and optional per-item tax support.
-- Additive only: widens shop checks and adds optional columns.

alter table public.shops drop constraint if exists shops_currency_check;
alter table public.shops add constraint shops_currency_check
  check (currency in ('INR','USD','GBP','AED','SGD','CAD','AUD'));

alter table public.shops drop constraint if exists shops_contact_phone_check;
alter table public.shops add constraint shops_contact_phone_check
  check (contact_phone is null or contact_phone ~ '^\+?[0-9]{7,15}$');

alter table public.shops
  add column if not exists diaspora_region text not null default 'IN'
    check (diaspora_region in ('IN','US','UK','UAE','SG','CA','AU')),
  add column if not exists tax_enabled boolean not null default false;

grant update (diaspora_region, tax_enabled) on public.shops to authenticated;

alter table public.bills add column if not exists tax_paise bigint;
alter table public.bill_items add column if not exists tax_rate_bp integer;
alter table public.bill_items add column if not exists tax_paise bigint;

create or replace function public.forbid_amount_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'bills' then
    if (new.total_paise, new.subtotal_paise, new.discount_paise, new.tax_paise, new.method, new.customer_id, new.cash_paise, new.upi_paise, new.credit_paise)
       is distinct from (old.total_paise, old.subtotal_paise, old.discount_paise, old.tax_paise, old.method, old.customer_id, old.cash_paise, old.upi_paise, old.credit_paise) then
      raise exception 'bill amounts cannot be changed; record a reversal instead';
    end if;
  elsif tg_table_name = 'bill_items' then
    if (new.qty_milli, new.rate_paise, new.total_paise) is distinct from (old.qty_milli, old.rate_paise, old.total_paise) then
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
