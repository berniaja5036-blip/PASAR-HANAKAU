drop policy if exists driver_docs_owner_upload on storage.objects;
create policy driver_docs_owner_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'driver-private-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not exists (
    select 1
    from public.driver_applications da
    where da.user_id = (select auth.uid())
      and da.status = 'approved'
  )
);
