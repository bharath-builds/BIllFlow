-- Products removed from the catalogue are archived, not deleted, so past
-- bills still resolve and restores do not bring them back as active.
alter table public.products add column if not exists archived_at timestamptz;
alter table public.products drop constraint if exists products_unit_check;
alter table public.products add constraint products_unit_check check (unit in ('kg','g','l','ml','packet','piece','dozen'));
