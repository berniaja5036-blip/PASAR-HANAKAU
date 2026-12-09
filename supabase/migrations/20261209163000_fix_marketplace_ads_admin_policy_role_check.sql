drop policy if exists marketplace_ads_admin_all on public.marketplace_ads;
create policy marketplace_ads_admin_all
on public.marketplace_ads
for all
to authenticated
using ((select public.current_user_has_role('admin')))
with check ((select public.current_user_has_role('admin')));
grant execute on function public.current_user_has_role(text) to authenticated;