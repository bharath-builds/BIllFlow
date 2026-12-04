-- PL/pgSQL does not short-circuit AND inside IF/ELSIF, so the 0001 trigger
-- referenced columns that do not exist on the table being updated (e.g.
-- NEW.qty_milli on bills) and failed every idempotent re-upload. Branch per
-- table with nested IFs instead.
create or replace function public.forbid_amount_change() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'bills' then
    if (new.total_paise, new.subtotal_paise, new.discount_paise, new.method, new.customer_id)
       is distinct from (old.total_paise, old.subtotal_paise, old.discount_paise, old.method, old.customer_id) then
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
