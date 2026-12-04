-- Defence in depth: Supabase grants every privilege on new public tables to
-- the `authenticated` role by default. Row Level Security already blocks the
-- operations below; revoking them as well means a future policy mistake
-- cannot open them up.
revoke insert, update, delete, truncate on public.shop_memberships from authenticated;
revoke delete, truncate on public.shops, public.profiles, public.shop_preferences,
  public.products, public.customers, public.bills, public.bill_items,
  public.payments, public.ledger_entries from authenticated;
revoke all on public.shops, public.profiles, public.shop_memberships, public.shop_preferences,
  public.products, public.customers, public.bills, public.bill_items,
  public.payments, public.ledger_entries from anon;
