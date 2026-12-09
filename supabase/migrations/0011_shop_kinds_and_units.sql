-- Shop kinds and units for clothing, medical and other shops.
--   * shops.category may now be 'medical' (onboarding offers kirana/grocery, clothing, medical, other;
--     the older values stay valid for shops created before).
--   * products.unit and learned_items.unit may now be 'metre' (cloth), 'strip' (a medicine patta)
--     and 'pair' (socks, shoes). bill_items.unit has no check, so nothing changes there.
-- Additive only: widened checks. Older rows stay valid; nothing is deleted or rewritten.
-- NOT applied automatically: run `npm run db:migrate` once it is approved.
alter table public.shops drop constraint if exists shops_category_check;
alter table public.shops add constraint shops_category_check
  check (category in ('grocery','clothing','medical','other','supermarket','vegetables','stationery','tea_stall','general'));

alter table public.products drop constraint if exists products_unit_check;
alter table public.products add constraint products_unit_check
  check (unit in ('kg','g','l','ml','packet','piece','dozen','metre','strip','pair'));

alter table public.learned_items drop constraint if exists learned_items_unit_check;
alter table public.learned_items add constraint learned_items_unit_check
  check (unit is null or unit in ('kg','g','l','ml','piece','packet','dozen','metre','strip','pair'));
