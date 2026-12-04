-- Phase 8: bills paid by UPI. Like cash bills they have no customer; the
-- amount and method stay unchangeable after saving (trigger from 0001/0002).
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.bills'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%method%'
  loop
    execute format('alter table public.bills drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.bills add constraint bills_method_check check (method in ('cash','upi','credit'));
alter table public.bills add constraint bills_customer_for_credit check (method <> 'credit' or customer_id is not null);
