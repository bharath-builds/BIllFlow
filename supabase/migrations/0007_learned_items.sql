-- Phase 5: what the assistant learned for each shop — other names for
-- products, customer nicknames and the unit a product is sold in when no unit
-- is said. Learned only from an explicit confirmation or added by hand.
-- Clients cannot delete: forgetting is a status change to 'deleted', and a
-- deleted item can never be changed again.

create table if not exists public.learned_items (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  id          text not null,
  kind        text not null check (kind in ('product_name','customer_nickname','preferred_unit')),
  phrase      text not null check (char_length(phrase) between 1 and 80),
  target_id   text not null,
  unit        text check (unit is null or unit in ('kg','g','l','ml','piece','packet','dozen')),
  source      text not null check (source in ('confirmation','manual')),
  status      text not null default 'active' check (status in ('active','deleted')),
  created_at  timestamptz not null,
  updated_at  timestamptz not null,
  primary key (shop_id, id),
  check ((kind = 'preferred_unit') = (unit is not null))
);
create index if not exists learned_items_active on public.learned_items (shop_id, kind) where status = 'active';

create or replace function public.guard_learned_item() returns trigger
language plpgsql as $$
begin
  if (new.kind, new.target_id, new.source, new.created_at) is distinct from (old.kind, old.target_id, old.source, old.created_at) then
    raise exception 'learned items cannot be moved to another product or customer; forget it and learn a new one';
  end if;
  if old.status = 'deleted' and (new.status, new.phrase, new.unit) is distinct from (old.status, old.phrase, old.unit) then
    raise exception 'a forgotten learned item cannot be changed';
  end if;
  return new;
end $$;

drop trigger if exists learned_items_guard on public.learned_items;
create trigger learned_items_guard before update on public.learned_items for each row execute function public.guard_learned_item();

alter table public.learned_items enable row level security;
drop policy if exists learned_items_select on public.learned_items;
drop policy if exists learned_items_insert on public.learned_items;
drop policy if exists learned_items_update on public.learned_items;
create policy learned_items_select on public.learned_items for select to authenticated using (public.is_member(shop_id));
create policy learned_items_insert on public.learned_items for insert to authenticated with check (public.is_member(shop_id));
create policy learned_items_update on public.learned_items for update to authenticated using (public.is_member(shop_id)) with check (public.is_member(shop_id));
revoke all on public.learned_items from anon;
revoke delete, truncate on public.learned_items from authenticated;
grant select, insert, update on public.learned_items to authenticated;
