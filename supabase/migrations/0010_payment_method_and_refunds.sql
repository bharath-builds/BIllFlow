-- Finale fixes: how a repayment came in (cash or UPI), advances handed back to customers
-- ('refund' ledger entries, with how they were paid), and where a bill line's rate came from.
-- Additive only: new optional columns and one widened check. Older rows stay valid; nothing is
-- deleted or rewritten. NOT applied automatically: run `npm run db:migrate` once it is approved.
alter table public.payments add column if not exists method text;
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check check (method is null or method in ('cash','upi'));

alter table public.ledger_entries add column if not exists method text;
alter table public.ledger_entries drop constraint if exists ledger_entries_method_check;
alter table public.ledger_entries add constraint ledger_entries_method_check check (method is null or method in ('cash','upi'));

-- A refund gives back part of a customer's advance: it moves the balance up towards zero.
alter table public.ledger_entries drop constraint if exists ledger_entries_kind_check;
alter table public.ledger_entries add constraint ledger_entries_kind_check
  check (kind in ('opening','credit','payment','reversal','refund'));
alter table public.ledger_entries drop constraint if exists ledger_entries_refund_positive;
alter table public.ledger_entries add constraint ledger_entries_refund_positive check (kind <> 'refund' or amount_paise > 0);

alter table public.bill_items add column if not exists rate_from text;
alter table public.bill_items drop constraint if exists bill_items_rate_from_check;
alter table public.bill_items add constraint bill_items_rate_from_check check (rate_from is null or rate_from in ('derived','amount'));
