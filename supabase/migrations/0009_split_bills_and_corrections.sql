-- Finale: bills paid in two ways (cash + udhaar, cash + UPI), the reason a bill was
-- reversed, the bill a correction replaces, and a note that tells customers with
-- similar names apart. All columns are optional, so older rows stay valid.
alter table public.bills add column if not exists cash_paise bigint;
alter table public.bills add column if not exists upi_paise bigint;
alter table public.bills add column if not exists credit_paise bigint;
alter table public.bills add column if not exists void_reason text;
alter table public.bills add column if not exists correction_of text;
alter table public.customers add column if not exists note text;

-- A split always adds up to the bill total, and udhaar needs a customer.
alter table public.bills drop constraint if exists bills_split_sums;
alter table public.bills add constraint bills_split_sums check (
  (cash_paise is null and upi_paise is null and credit_paise is null)
  or (cash_paise >= 0 and upi_paise >= 0 and credit_paise >= 0 and cash_paise + upi_paise + credit_paise = total_paise)
);
alter table public.bills drop constraint if exists bills_customer_for_split_credit;
alter table public.bills add constraint bills_customer_for_split_credit check (coalesce(credit_paise, 0) = 0 or customer_id is not null);

-- The split is part of the money record: it cannot change after saving either.
create or replace function public.forbid_amount_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'bills' then
    if (new.total_paise, new.subtotal_paise, new.discount_paise, new.method, new.customer_id, new.cash_paise, new.upi_paise, new.credit_paise)
       is distinct from (old.total_paise, old.subtotal_paise, old.discount_paise, old.method, old.customer_id, old.cash_paise, old.upi_paise, old.credit_paise) then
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
