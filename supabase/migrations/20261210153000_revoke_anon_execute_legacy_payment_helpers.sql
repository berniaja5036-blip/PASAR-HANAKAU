-- Remove anonymous direct invocation of legacy payment RPCs and trigger helpers.
-- Authenticated application flows keep their existing execute permission.
revoke execute on function public.buyer_submit_order_payment(uuid, uuid, text) from public, anon;
grant execute on function public.buyer_submit_order_payment(uuid, uuid, text) to authenticated;

revoke execute on function public.seller_submit_marketplace_ad_payment(uuid, text) from public, anon;
grant execute on function public.seller_submit_marketplace_ad_payment(uuid, text) to authenticated;

revoke execute on function public.guard_order_payment_submission_update() from public, anon;
grant execute on function public.guard_order_payment_submission_update() to authenticated;

revoke execute on function public.sync_delivery_fee_payment_status() from public, anon;
grant execute on function public.sync_delivery_fee_payment_status() to authenticated;
