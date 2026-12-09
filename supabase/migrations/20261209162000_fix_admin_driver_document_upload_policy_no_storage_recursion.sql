drop policy if exists driver_docs_admin_repair_upload on storage.objects;
create policy driver_docs_admin_repair_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'driver-private-documents'
  and coalesce((select public.is_admin()), false)
  and (storage.foldername(name))[1] is not null
  and storage.filename(name) like 'admin-repair-%'
  and exists (
    select 1
    from public.driver_applications da
    where da.user_id::text = (storage.foldername(name))[1]
      and da.status = 'approved'
  )
);