-- Add covering indexes for foreign keys identified by Supabase performance advisors.
-- These indexes do not change application behavior or row-level access rules.
create index if not exists marketplace_ads_product_id_idx
  on public.marketplace_ads (product_id);

create index if not exists marketplace_ads_reviewed_by_idx
  on public.marketplace_ads (reviewed_by);

create index if not exists marketplace_ads_shop_id_idx
  on public.marketplace_ads (shop_id);

create index if not exists order_payment_submissions_payment_method_id_idx
  on public.order_payment_submissions (payment_method_id);

create index if not exists order_payment_submissions_reviewed_by_idx
  on public.order_payment_submissions (reviewed_by);
